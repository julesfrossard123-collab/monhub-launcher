use crate::games;
use crate::models::{AppConfig, ModEntry, ModGameProfile, NexusModPreview};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::os::windows::fs::MetadataExt;
use std::os::windows::process::CommandExt;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};

const CREATE_NO_WINDOW: u32 = 0x08000000;
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;

static NEXUS_GAME_CACHE: OnceLock<Mutex<HashMap<String, Option<String>>>> = OnceLock::new();
static NEXUS_MODS_CACHE: OnceLock<Mutex<HashMap<String, Vec<NexusModPreview>>>> = OnceLock::new();
static REGISTERED_MOD_PROFILES: OnceLock<Mutex<Vec<(PathBuf, PathBuf, String)>>> = OnceLock::new();

const BANNERLORD_VANILLA_MODULES: &[&str] = &[
    "native",
    "sandbox",
    "sandboxcore",
    "storymode",
    "custombattle",
    "birthanddeath",
    "multiplayer",
    "fastmode",
    "navaldlc",
];

fn is_protected_vanilla_entry(root: &Path, file_name: &str) -> bool {
    let root_leaf = root
        .file_name()
        .map(|s| s.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    if root_leaf == "modules" {
        let lower = file_name.to_ascii_lowercase();
        if BANNERLORD_VANILLA_MODULES.contains(&lower.as_str()) {
            return true;
        }
    }
    false
}

fn is_symlink_or_junction(path: &Path) -> bool {
    match fs::symlink_metadata(path) {
        Ok(meta) => {
            meta.file_type().is_symlink()
                || (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0
        }
        Err(_) => false,
    }
}

fn validate_single_normal_filename(file_name: &str) -> Result<&str, String> {
    if file_name.is_empty() || file_name.contains('\0') {
        return Err("Nom de fichier mod invalide.".to_string());
    }
    let mut comps = Path::new(file_name).components();
    match (comps.next(), comps.next()) {
        (Some(Component::Normal(_)), None) => Ok(file_name),
        _ => Err(format!("Nom de fichier non autorisé : {}", file_name)),
    }
}

fn normalize_path_key(path: &Path) -> String {
    let resolved = if let Ok(c) = fs::canonicalize(path) {
        c
    } else {
        // Canonicalize the nearest existing ancestor and re-append remaining normal components
        let mut suffix: Vec<std::ffi::OsString> = Vec::new();
        let mut cur = path;
        let base = loop {
            if let Ok(c) = fs::canonicalize(cur) {
                break c;
            }
            match (cur.file_name(), cur.parent()) {
                (Some(name), Some(parent)) => {
                    suffix.push(name.to_os_string());
                    cur = parent;
                }
                _ => break path.to_path_buf(),
            }
        };
        let mut rebuilt = base;
        for part in suffix.into_iter().rev() {
            rebuilt.push(part);
        }
        rebuilt
    };

    let s = resolved.to_string_lossy().to_string();
    let stripped = s.strip_prefix(r"\\?\").unwrap_or(&s);
    stripped
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_ascii_lowercase()
}

fn registered_profiles_lock() -> &'static Mutex<Vec<(PathBuf, PathBuf, String)>> {
    REGISTERED_MOD_PROFILES.get_or_init(|| Mutex::new(Vec::new()))
}

fn find_registered_profile_in_cache(
    root_key: &str,
    backup_key: Option<&str>,
) -> Option<(PathBuf, PathBuf, String)> {
    let guard = registered_profiles_lock()
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    guard
        .iter()
        .find(|(r, b, _)| {
            normalize_path_key(r) == root_key
                && backup_key.map_or(true, |bk| normalize_path_key(b) == bk)
        })
        .cloned()
}

fn resolve_registered_profile(
    root_path: &str,
    backup_path: Option<&str>,
) -> Result<(PathBuf, PathBuf, String), String> {
    let root_key = normalize_path_key(Path::new(root_path));
    let backup_key = backup_path.map(|b| normalize_path_key(Path::new(b)));
    if let Some(found) = find_registered_profile_in_cache(&root_key, backup_key.as_deref()) {
        return Ok(found);
    }
    // Cold cache or newly added profile: refresh once from config
    let cfg = crate::config::load_config();
    let _ = scan_mod_profiles(&cfg);
    find_registered_profile_in_cache(&root_key, backup_key.as_deref())
        .ok_or_else(|| "Dossier de mods non reconnu ou non autorisé.".to_string())
}

const GTAV_MOD_EXACT: &[&str] = &[
    "mods",
    "scripts",
    "menyoostuff",
    "lml",
    "reshade-shaders",
    "dinput8.dll",
    "scripthookv.dll",
    "scripthookvdotnet.dll",
    "scripthookvdotnet2.dll",
    "scripthookvdotnet3.dll",
    "scripthookvdotnet.ini",
    "scripthookvdotnet.asi",
    "openiv.asi",
    "menyoo.asi",
    "nativetrainer.asi",
    "trainerv.asi",
    "trainerv.ini",
    "asiloader.log",
    "scripthookv.log",
    "dinput8.log",
    "dxgi.dll",
    "reshade.ini",
    "reshade.log",
    "args.txt",
    "vfs.dll",
    "heapadjuster.asi",
    "heapadjuster.ini",
    "packfilelimitadjuster.asi",
    "packfilelimitadjuster.ini",
];

fn is_gtav_mod_item(file_name: &str) -> bool {
    let lower = file_name.to_lowercase();
    if GTAV_MOD_EXACT.contains(&lower.as_str()) {
        return true;
    }
    lower.ends_with(".asi")
        || lower.starts_with("scripthook")
        || lower.starts_with("reshade")
        || lower.starts_with("menyoo")
}

fn entry_size(path: &Path) -> u64 {
    if path.is_file() {
        fs::metadata(path).map(|m| m.len()).unwrap_or(0)
    } else {
        0
    }
}

fn normalize_game_key(name: &str) -> String {
    name.to_lowercase()
        .replace("™", "")
        .replace("®", "")
        .replace(":", " ")
        .replace("-", " ")
        .replace("'", "")
        .replace(".", " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Fast local mapping for well-known PC games on Nexus Mods -> (nexus_domain, optional_relative_mods_subdir)
fn known_nexus_game(name: &str) -> Option<(&'static str, Option<&'static str>)> {
    let n = normalize_game_key(name);
    let table: &[(&str, &str, Option<&str>)] = &[
        ("grand theft auto v", "gta5", None),
        ("gta v", "gta5", None),
        ("gta 5", "gta5", None),
        ("fallout 4", "fallout4", Some("Data\\Mods")),
        ("fallout new vegas", "newvegas", Some("Data\\Mods")),
        ("fallout 3", "fallout3", Some("Data\\Mods")),
        ("fallout 76", "fallout76", Some("Data\\Mods")),
        ("skyrim special edition", "skyrimspecialedition", Some("Data\\Mods")),
        ("the elder scrolls v skyrim special edition", "skyrimspecialedition", Some("Data\\Mods")),
        ("the elder scrolls v skyrim", "skyrim", Some("Data\\Mods")),
        ("cyberpunk 2077", "cyberpunk2077", Some("archive\\pc\\mod")),
        ("red dead redemption 2", "reddeadredemption2", Some("lml")),
        ("the witcher 3", "witcher3", Some("mods")),
        ("the witcher 3 wild hunt", "witcher3", Some("mods")),
        ("baldurs gate 3", "baldursgate3", Some("Mods")),
        ("elden ring", "eldenring", Some("mods")),
        ("starfield", "starfield", Some("Data\\Mods")),
        ("hogwarts legacy", "hogwartslegacy", Some("Phoenix\\Content\\Paks\\~mods")),
        ("stardew valley", "stardewvalley", Some("Mods")),
        ("beamng drive", "beamngdrive", None),
        ("farming simulator 22", "farmingsimulator22", None),
        ("farming simulator 25", "farmingsimulator25", None),
        ("watch dogs", "watchdogs", Some("mods")),
        ("watch dogs 2", "watchdogs2", Some("mods")),
        ("watch dogs legion", "watchdogslegion", Some("mods")),
        ("forza horizon 5", "forzahorizon5", Some("mods")),
        ("forza horizon 4", "forzahorizon4", Some("mods")),
        ("microsoft flight simulator", "microsoftflightsimulator", Some("Community")),
        ("microsoft flight simulator 2024", "microsoftflightsimulator2024", Some("Community")),
        ("assetto corsa", "assettocorsa", Some("mods")),
        ("euro truck simulator 2", "eurotrucksimulator2", None),
        ("american truck simulator", "americantrucksimulator", None),
        ("palworld", "palworld", Some("Pal\\Content\\Paks\\~mods")),
        ("lethal company", "lethalcompany", Some("BepInEx\\plugins")),
        ("valheim", "valheim", Some("BepInEx\\plugins")),
        ("ready or not", "readyornot", Some("ReadyOrNot\\Content\\Paks\\~mods")),
        ("sons of the forest", "sonsoftheforest", Some("Mods")),
        ("subnautica", "subnautica", Some("BepInEx\\plugins")),
        ("terraria", "terraria", Some("Mods")),
        ("no mans sky", "nomanssky", Some("GAMEDATA\\PCBANKS\\MODS")),
        ("satisfactory", "satisfactory", Some("FactoryGame\\Mods")),
        ("mount blade ii bannerlord", "mountandblade2bannerlord", Some("Modules")),
        ("monster hunter world", "monsterhunterworld", Some("nativePC")),
        ("monster hunter rise", "monsterhunterrise", Some("reframework\\plugins")),
        ("resident evil 4", "residentevil42023", Some("reframework\\plugins")),
        ("resident evil 2", "residentevil22019", Some("reframework\\plugins")),
        ("resident evil village", "residentevilvillage", Some("reframework\\plugins")),
        ("cities skylines", "citiesskylines", Some("Files\\Mods")),
        ("cities skylines ii", "citiesskylines2", Some("Mods")),
        ("rocket league", "rocketleague", Some("mods")),
        ("the escapists 2", "theescapists2", Some("mods")),
        ("the escapists", "theescapists", Some("mods")),
        ("garrys mod", "garrysmod", Some("garrysmod\\addons")),
        ("left 4 dead 2", "left4dead2", Some("left4dead2\\addons")),
        ("counter strike 2", "counterstrike2", Some("mods")),
        ("dying light 2", "dyinglight2", Some("mods")),
        ("dying light", "dyinglight", Some("mods")),
        ("far cry 5", "farcry5", Some("mods")),
        ("far cry 6", "farcry6", Some("mods")),
        ("assassins creed valhalla", "assassinscreedvalhalla", Some("mods")),
        ("assassins creed odyssey", "assassinscreedodyssey", Some("mods")),
        ("assassins creed origins", "assassinscreedorigins", Some("mods")),
        ("assassins creed mirage", "assassinscreedmirage", Some("mods")),
        ("kingdom come deliverance", "kingdomcomedeliverance", Some("Mods")),
        ("kingdom come deliverance ii", "kingdomcomedeliverance2", Some("Mods")),
        ("dragon ball sparking zero", "dragonballsparkingzero", Some("SparkingZERO\\Content\\Paks\\~mods")),
        ("helldivers 2", "helldivers2", Some("mods")),
        ("marvels spider man remastered", "marvelsspidermanremastered", Some("mods")),
        ("god of war", "godofwar", Some("mods")),
        ("dark souls iii", "darksouls3", Some("mods")),
        ("sekiro shadows die twice", "sekiro", Some("mods")),
        ("hollow knight", "hollowknight", Some("hollow_knight_Data\\Managed\\Mods")),
        ("rimworld", "rimworld", Some("Mods")),
        ("project zomboid", "projectzomboid", Some("mods")),
        ("7 days to die", "7daystodie", Some("Mods")),
        ("ark survival evolved", "arksurvivalevolved", Some("ShooterGame\\Content\\Mods")),
        ("rust", "rust", Some("mods")),
        ("beamng", "beamngdrive", None),
        ("minecraft legends", "minecraftlegends", Some("mods")),
        ("minecraft dungeons", "minecraftdungeons", Some("Dungeons\\Content\\Paks\\~mods")),
        ("the stanley parable ultra deluxe", "thestanleyparableultradeluxe", Some("mods")),
        ("untitled goose game", "untitledgoosegame", Some("mods")),
    ];

    for (key, domain, subdir) in table {
        if n == *key {
            return Some((*domain, *subdir));
        }
    }
    // Partial prefix match for editions (e.g. "Grand Theft Auto V Enhanced" or "GTA V Legacy")
    if n.contains("grand theft auto v") || n.starts_with("gta v") || n.starts_with("gta legacy") {
        return Some(("gta5", None));
    }
    if n.starts_with("fallout 4") {
        return Some(("fallout4", Some("Data\\Mods")));
    }
    if n.starts_with("farming simulator 22") {
        return Some(("farmingsimulator22", None));
    }
    if n.starts_with("farming simulator 25") {
        return Some(("farmingsimulator25", None));
    }
    if n.starts_with("beamng") {
        return Some(("beamngdrive", None));
    }
    None
}

fn nexus_graphql_post(query: &str) -> Option<Value> {
    let body = serde_json::json!({ "query": query }).to_string();
    let out = Command::new("curl.exe")
        .args([
            "-sS",
            "--max-time",
            "8",
            "-X",
            "POST",
            "-H",
            "Content-Type: application/json",
            "-H",
            "User-Agent: MonHubLauncher/0.3",
            "-d",
            &body,
            "https://api.nexusmods.com/v2/graphql",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    serde_json::from_slice(&out.stdout).ok()
}

/// Live fallback lookup on Nexus Mods GraphQL for installed games not in the static table
fn lookup_nexus_domain_live(game_name: &str) -> Option<String> {
    let norm = normalize_game_key(game_name);
    if norm.len() < 3
        || norm.contains("minecraft")
        || norm.contains("fortnite")
        || norm.contains("call of duty")
        || norm.contains("valorant")
        || norm.contains("league of legends")
    {
        return None;
    }

    let cache = NEXUS_GAME_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(guard) = cache.lock() {
        if let Some(cached) = guard.get(&norm) {
            return cached.clone();
        }
    }

    let escaped = game_name.replace('\\', "").replace('"', "");
    let query = format!(
        "{{ games(filter: {{ name: {{ value: \"{}\", op: WILDCARD }} }}, count: 6) {{ nodes {{ name domainName }} }} }}",
        escaped
    );

    let mut matched_domain: Option<String> = None;
    if let Some(json) = nexus_graphql_post(&query) {
        if let Some(nodes) = json
            .get("data")
            .and_then(|d| d.get("games"))
            .and_then(|g| g.get("nodes"))
            .and_then(|n| n.as_array())
        {
            for node in nodes {
                let Some(n_name) = node.get("name").and_then(|v| v.as_str()) else {
                    continue;
                };
                let Some(domain) = node.get("domainName").and_then(|v| v.as_str()) else {
                    continue;
                };
                if normalize_game_key(n_name) == norm {
                    matched_domain = Some(domain.to_string());
                    break;
                }
            }
        }
    }

    if let Ok(mut guard) = cache.lock() {
        guard.insert(norm, matched_domain.clone());
    }
    matched_domain
}

pub fn fetch_nexus_mods_preview(domain: &str, limit: u32) -> Result<Vec<NexusModPreview>, String> {
    let clean_domain = domain.trim().to_lowercase();
    if clean_domain.is_empty() {
        return Ok(Vec::new());
    }

    let cache = NEXUS_MODS_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(guard) = cache.lock() {
        if let Some(cached) = guard.get(&clean_domain) {
            return Ok(cached.clone());
        }
    }

    let count = limit.clamp(1, 12);
    let query = format!(
        "{{ mods(filter: {{ gameDomainName: {{ value: \"{}\", op: EQUALS }} }}, sort: {{ endorsements: {{ direction: DESC }} }}, count: {}) {{ nodes {{ modId name summary author pictureUrl endorsements downloads version }} }} }}",
        clean_domain, count
    );

    let json = nexus_graphql_post(&query)
        .ok_or_else(|| "Impossible de contacter Nexus Mods pour le moment.".to_string())?;

    let mut results = Vec::new();
    if let Some(nodes) = json
        .get("data")
        .and_then(|d| d.get("mods"))
        .and_then(|m| m.get("nodes"))
        .and_then(|n| n.as_array())
    {
        for node in nodes {
            let mod_id = node.get("modId").and_then(|v| v.as_u64()).unwrap_or(0);
            if mod_id == 0 {
                continue;
            }
            let name = node
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("Mod sans nom")
                .to_string();
            let summary = node
                .get("summary")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let author = node
                .get("author")
                .and_then(|v| v.as_str())
                .unwrap_or("Auteur Nexus")
                .to_string();
            let picture_url = node
                .get("pictureUrl")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string());
            let endorsements = node.get("endorsements").and_then(|v| v.as_u64()).unwrap_or(0);
            let downloads = node.get("downloads").and_then(|v| v.as_u64()).unwrap_or(0);
            let version = node
                .get("version")
                .and_then(|v| v.as_str())
                .unwrap_or("1.0")
                .to_string();

            results.push(NexusModPreview {
                mod_id,
                name,
                summary,
                author,
                picture_url,
                endorsements,
                downloads,
                version,
                mod_url: format!("https://www.nexusmods.com/{}/mods/{}", clean_domain, mod_id),
            });
        }
    }

    if let Ok(mut guard) = cache.lock() {
        guard.insert(clean_domain, results.clone());
    }
    Ok(results)
}

#[derive(Clone)]
struct CfAddonMeta {
    name: String,
    version: Option<String>,
    thumbnail_url: Option<String>,
    website_url: Option<String>,
}

fn extract_jar_version(file_name: &str) -> Option<String> {
    let stem = file_name
        .strip_suffix(".jar")
        .or_else(|| file_name.strip_suffix(".zip"))
        .unwrap_or(file_name);
    for token in stem.split(|c| c == '-' || c == '_') {
        let trimmed = token.trim_start_matches('v').trim_start_matches('V');
        if trimmed.chars().next().map(|c| c.is_ascii_digit()).unwrap_or(false)
            && trimmed.contains('.')
            && trimmed.len() <= 18
        {
            return Some(token.to_string());
        }
    }
    None
}

fn format_mod_loader(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower.starts_with("fabric-") {
        format!("Fabric {}", raw.trim_start_matches("fabric-"))
    } else if lower.starts_with("forge-") {
        format!("Forge {}", raw.trim_start_matches("forge-"))
    } else if lower.starts_with("neoforge-") {
        format!("NeoForge {}", raw.trim_start_matches("neoforge-"))
    } else if lower.starts_with("quilt-") {
        format!("Quilt {}", raw.trim_start_matches("quilt-"))
    } else {
        raw.to_string()
    }
}

fn scan_profile(
    id: String,
    game_name: String,
    kind: &str,
    source: &str,
    root: PathBuf,
    backup: PathBuf,
    nexus_domain: Option<String>,
    mc_version: Option<String>,
    mod_loader: Option<String>,
    cover_url: Option<String>,
    cf_addons: Option<&HashMap<String, CfAddonMeta>>,
) -> ModGameProfile {
    let mut mods: Vec<ModEntry> = Vec::new();
    let mut active_count = 0usize;
    let mut disabled_count = 0usize;

    let build_entry = |p: &Path, fname: String, enabled: bool| -> ModEntry {
        let meta = cf_addons.and_then(|m| m.get(&fname.to_lowercase()));
        let name = meta
            .map(|m| m.name.clone())
            .unwrap_or_else(|| {
                p.file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| fname.clone())
            });
        let version = meta
            .and_then(|m| m.version.clone())
            .or_else(|| extract_jar_version(&fname));
        ModEntry {
            id: format!("{}:{}:{}", id, if enabled { "on" } else { "off" }, fname),
            name,
            file_name: fname,
            path: p.to_string_lossy().to_string(),
            enabled,
            is_dir: p.is_dir(),
            size_bytes: entry_size(p),
            version,
            thumbnail_url: meta.and_then(|m| m.thumbnail_url.clone()),
            website_url: meta.and_then(|m| m.website_url.clone()),
        }
    };

    if let Ok(entries) = fs::read_dir(&root) {
        for entry in entries.flatten() {
            let p = entry.path();
            let fname = entry.file_name().to_string_lossy().to_string();
            if fname.starts_with("_MonHub_")
                || fname == "_disabled"
                || fname.starts_with('.')
                || is_protected_vanilla_entry(&root, &fname)
            {
                continue;
            }
            let include = if kind == "gtav" {
                is_gtav_mod_item(&fname)
            } else {
                true
            };
            if !include {
                continue;
            }
            active_count += 1;
            mods.push(build_entry(&p, fname, true));
        }
    }

    if let Ok(entries) = fs::read_dir(&backup) {
        for entry in entries.flatten() {
            let p = entry.path();
            let fname = entry.file_name().to_string_lossy().to_string();
            if fname.starts_with('.') {
                continue;
            }
            disabled_count += 1;
            mods.push(build_entry(&p, fname, false));
        }
    }

    mods.sort_by(|a, b| {
        b.enabled
            .cmp(&a.enabled)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    ModGameProfile {
        id,
        game_name,
        kind: kind.to_string(),
        source: source.to_string(),
        root_path: root.to_string_lossy().to_string(),
        backup_path: backup.to_string_lossy().to_string(),
        active_count,
        disabled_count,
        is_vanilla: active_count == 0,
        mods,
        nexus_domain,
        mc_version,
        mod_loader,
        cover_url,
    }
}

fn find_beamng_mods_dir() -> Option<PathBuf> {
    let local = std::env::var("LOCALAPPDATA").ok()?;
    let base = PathBuf::from(local).join("BeamNG.drive");
    if !base.exists() {
        return None;
    }
    let mut versions: Vec<PathBuf> = fs::read_dir(&base)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir() && p.join("mods").exists())
        .collect();
    versions.sort();
    versions.pop().map(|v| v.join("mods"))
}

fn scan_curseforge_profiles(profiles: &mut Vec<ModGameProfile>, seen_roots: &mut HashSet<String>) {
    let mut cf_bases: Vec<PathBuf> = Vec::new();
    if let Ok(home) = std::env::var("USERPROFILE") {
        cf_bases.push(
            PathBuf::from(home)
                .join("curseforge")
                .join("minecraft")
                .join("Instances"),
        );
    }
    cf_bases.push(PathBuf::from("D:\\curseforge\\minecraft\\Instances"));
    cf_bases.push(PathBuf::from("E:\\curseforge\\minecraft\\Instances"));

    for base in cf_bases {
        if !base.exists() || !base.is_dir() {
            continue;
        }
        let Ok(entries) = fs::read_dir(&base) else {
            continue;
        };
        let mut instance_dirs: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        instance_dirs.sort();

        for inst_dir in instance_dirs {
            let folder_name = inst_dir
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default();
            if folder_name.is_empty() || folder_name.starts_with('.') {
                continue;
            }
            let mods_dir = inst_dir.join("mods");
            if !mods_dir.exists() {
                continue;
            }
            let key = mods_dir.to_string_lossy().to_lowercase();
            if !seen_roots.insert(key) {
                continue;
            }

            let mut mc_version: Option<String> = None;
            let mut mod_loader: Option<String> = None;
            let mut display_name = folder_name.clone();
            let mut addons_map: HashMap<String, CfAddonMeta> = HashMap::new();

            let inst_json_path = inst_dir.join("minecraftinstance.json");
            if let Ok(raw) = fs::read_to_string(&inst_json_path) {
                if let Ok(json) = serde_json::from_str::<Value>(&raw) {
                    if let Some(n) = json.get("name").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
                        display_name = n.to_string();
                    }
                    mc_version = json
                        .get("gameVersion")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string());
                    mod_loader = json
                        .get("baseModLoader")
                        .and_then(|b| b.get("name"))
                        .and_then(|v| v.as_str())
                        .map(format_mod_loader);

                    if let Some(addons) = json.get("installedAddons").and_then(|v| v.as_array()) {
                        for addon in addons {
                            let addon_name = addon
                                .get("name")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            let file_obj = addon.get("installedFile");
                            let file_name = file_obj
                                .and_then(|f| f.get("fileNameOnDisk"))
                                .and_then(|v| v.as_str())
                                .or_else(|| {
                                    file_obj
                                        .and_then(|f| f.get("fileName"))
                                        .and_then(|v| v.as_str())
                                })
                                .unwrap_or("");
                            if file_name.is_empty() || addon_name.is_empty() {
                                continue;
                            }
                            let ver = extract_jar_version(file_name).or_else(|| {
                                file_obj
                                    .and_then(|f| f.get("displayName"))
                                    .and_then(|v| v.as_str())
                                    .map(|s| s.to_string())
                            });
                            let thumb = addon
                                .get("thumbnailUrl")
                                .and_then(|v| v.as_str())
                                .filter(|s| !s.is_empty())
                                .map(|s| s.to_string());
                            let url = addon
                                .get("webSiteURL")
                                .and_then(|v| v.as_str())
                                .filter(|s| !s.is_empty())
                                .map(|s| s.to_string());
                            addons_map.insert(
                                file_name.to_lowercase(),
                                CfAddonMeta {
                                    name: addon_name,
                                    version: ver,
                                    thumbnail_url: thumb,
                                    website_url: url,
                                },
                            );
                        }
                    }
                }
            }

            let backup = mods_dir.join("_disabled");
            let id = format!(
                "cf-{}",
                folder_name
                    .to_lowercase()
                    .chars()
                    .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
                    .collect::<String>()
            );

            profiles.push(scan_profile(
                id,
                display_name,
                "folder",
                "curseforge",
                mods_dir,
                backup,
                None,
                mc_version,
                mod_loader,
                None,
                Some(&addons_map),
            ));
        }
    }

    // Standard .minecraft\mods fallback
    if let Ok(appdata) = std::env::var("APPDATA") {
        let std_mc = PathBuf::from(appdata).join(".minecraft").join("mods");
        if std_mc.exists() && std_mc.is_dir() {
            let key = std_mc.to_string_lossy().to_lowercase();
            if seen_roots.insert(key) {
                let backup = std_mc.join("_disabled");
                profiles.push(scan_profile(
                    "mc-standard".to_string(),
                    "Minecraft (.minecraft)".to_string(),
                    "folder",
                    "curseforge",
                    std_mc,
                    backup,
                    None,
                    Some("Standard".to_string()),
                    None,
                    None,
                    None,
                ));
            }
        }
    }
}

pub fn scan_mod_profiles(config: &AppConfig) -> Vec<ModGameProfile> {
    let mut profiles: Vec<ModGameProfile> = Vec::new();
    let mut seen_roots: HashSet<String> = HashSet::new();
    let mut seen_nexus_domains: HashSet<String> = HashSet::new();

    // 1. Auto-detect GTA V installs (including Legacy) with safe root quarantine
    let gtav_candidates = [
        ("gtav-steam-e", "Grand Theft Auto V (Steam E:)", PathBuf::from("E:\\SteamLibrary\\steamapps\\common\\Grand Theft Auto V")),
        ("gtav-steam-c", "Grand Theft Auto V (Steam C:)", PathBuf::from("C:\\Program Files (x86)\\Steam\\steamapps\\common\\Grand Theft Auto V")),
        ("gtav-legacy-e", "Grand Theft Auto V Legacy (E:)", PathBuf::from("E:\\gta legacy")),
        ("gtav-epic-c", "Grand Theft Auto V (Epic)", PathBuf::from("C:\\Program Files\\Epic Games\\GTAV")),
        ("gtav-rockstar", "Grand Theft Auto V (Rockstar)", PathBuf::from("C:\\Program Files\\Rockstar Games\\Grand Theft Auto V")),
    ];
    for (id, label, path) in gtav_candidates {
        if path.join("GTA5.exe").exists() || path.join("mods").exists() || path.join("dinput8.dll").exists() {
            let key = path.to_string_lossy().to_lowercase();
            if seen_roots.insert(key) {
                let backup = path
                    .parent()
                    .map(|p| p.join(format!("_MonHub_VanillaBackup_{}", id)))
                    .unwrap_or_else(|| path.join("_MonHub_Disabled"));
                seen_nexus_domains.insert("gta5".to_string());
                profiles.push(scan_profile(
                    id.to_string(),
                    label.to_string(),
                    "gtav",
                    "nexus",
                    path,
                    backup,
                    Some("gta5".to_string()),
                    None,
                    None,
                    None,
                    None,
                ));
            }
        }
    }

    // 2. Scan ALL installed games from library and match with Nexus Mods
    let installed_games = games::scan_all_games(config);
    let user_docs = std::env::var("USERPROFILE")
        .ok()
        .map(|h| PathBuf::from(h).join("Documents").join("My Games"));

    for game in installed_games {
        if game.category != "game" {
            continue;
        }
        let norm = normalize_game_key(&game.name);
        if norm.contains("minecraft") && !norm.contains("legends") && !norm.contains("dungeons") {
            continue; // Handled in CurseForge Minecraft section
        }

        let (domain, preferred_subdir) = if let Some((d, sub)) = known_nexus_game(&game.name) {
            (d.to_string(), sub.map(|s| s.to_string()))
        } else if let Some(d) = lookup_nexus_domain_live(&game.name) {
            (d, Some("mods".to_string()))
        } else {
            continue;
        };

        // Avoid duplicate profiles for the same Nexus domain (GTA V already handled above with all installs)
        if domain == "gta5" && seen_nexus_domains.contains("gta5") {
            // Attach cover_url to existing GTA V profiles if we have one
            if let Some(cover) = game.cover_url.clone().or(game.cover_path.clone()) {
                for p in &mut profiles {
                    if p.nexus_domain.as_deref() == Some("gta5") && p.cover_url.is_none() {
                        p.cover_url = Some(cover.clone());
                    }
                }
            }
            continue;
        }
        if !seen_nexus_domains.insert(domain.clone()) {
            continue;
        }

        // Resolve safe mod folder for this game
        if domain == "gta5" {
            if let Some(install_dir) = &game.install_dir {
                let base = PathBuf::from(install_dir);
                let key = base.to_string_lossy().to_lowercase();
                if base.exists() && seen_roots.insert(key) {
                    let backup = base
                        .parent()
                        .map(|p| p.join("_MonHub_VanillaBackup_gtav"))
                        .unwrap_or_else(|| base.join("_MonHub_Disabled"));
                    let cover = game.cover_url.clone().or(game.cover_path.clone());
                    profiles.push(scan_profile(
                        "gtav-detected".to_string(),
                        game.name.clone(),
                        "gtav",
                        "nexus",
                        base,
                        backup,
                        Some("gta5".to_string()),
                        None,
                        None,
                        cover,
                        None,
                    ));
                }
            }
            continue;
        }

        let mod_root: Option<PathBuf> = if domain == "beamngdrive" {
            find_beamng_mods_dir()
        } else if domain == "farmingsimulator22" {
            user_docs
                .as_ref()
                .map(|d| d.join("FarmingSimulator2022").join("mods"))
        } else if domain == "farmingsimulator25" {
            user_docs
                .as_ref()
                .map(|d| d.join("FarmingSimulator2025").join("mods"))
        } else if domain == "eurotrucksimulator2" {
            std::env::var("USERPROFILE")
                .ok()
                .map(|h| PathBuf::from(h).join("Documents").join("Euro Truck Simulator 2").join("mod"))
        } else if let Some(install_dir) = &game.install_dir {
            let base = PathBuf::from(install_dir);
            if let Some(sub) = preferred_subdir {
                Some(base.join(sub))
            } else {
                Some(base.join("mods"))
            }
        } else {
            None
        };

        let Some(root_path) = mod_root else {
            continue;
        };
        let key = root_path.to_string_lossy().to_lowercase();
        if !seen_roots.insert(key) {
            continue;
        }
        let backup = root_path.join("_disabled");
        let id = format!("nexus-{}", domain);
        let cover = game.cover_url.clone().or(game.cover_path.clone());

        profiles.push(scan_profile(
            id,
            game.name.clone(),
            "folder",
            "nexus",
            root_path,
            backup,
            Some(domain),
            None,
            None,
            cover,
            None,
        ));
    }

    // 3. Dedicated Farming Simulator & BeamNG checks in case Documents/LocalAppData exists outside Steam scan
    if !seen_nexus_domains.contains("farmingsimulator25") {
        if let Some(docs) = &user_docs {
            let p = docs.join("FarmingSimulator2025").join("mods");
            if p.exists() && seen_roots.insert(p.to_string_lossy().to_lowercase()) {
                seen_nexus_domains.insert("farmingsimulator25".to_string());
                let backup = p.join("_disabled");
                profiles.push(scan_profile(
                    "nexus-farmingsimulator25".to_string(),
                    "Farming Simulator 25".to_string(),
                    "folder",
                    "nexus",
                    p,
                    backup,
                    Some("farmingsimulator25".to_string()),
                    None,
                    None,
                    None,
                    None,
                ));
            }
        }
    }
    if !seen_nexus_domains.contains("farmingsimulator22") {
        if let Some(docs) = &user_docs {
            let p = docs.join("FarmingSimulator2022").join("mods");
            if p.exists() && seen_roots.insert(p.to_string_lossy().to_lowercase()) {
                seen_nexus_domains.insert("farmingsimulator22".to_string());
                let backup = p.join("_disabled");
                profiles.push(scan_profile(
                    "nexus-farmingsimulator22".to_string(),
                    "Farming Simulator 22".to_string(),
                    "folder",
                    "nexus",
                    p,
                    backup,
                    Some("farmingsimulator22".to_string()),
                    None,
                    None,
                    None,
                    None,
                ));
            }
        }
    }
    if !seen_nexus_domains.contains("beamngdrive") {
        if let Some(p) = find_beamng_mods_dir() {
            if seen_roots.insert(p.to_string_lossy().to_lowercase()) {
                seen_nexus_domains.insert("beamngdrive".to_string());
                let backup = p.join("_disabled");
                profiles.push(scan_profile(
                    "nexus-beamngdrive".to_string(),
                    "BeamNG.drive".to_string(),
                    "folder",
                    "nexus",
                    p,
                    backup,
                    Some("beamngdrive".to_string()),
                    None,
                    None,
                    None,
                    None,
                ));
            }
        }
    }

    // 4. Scan CurseForge Minecraft profiles
    scan_curseforge_profiles(&mut profiles, &mut seen_roots);

    // 5. User-added custom mod folders
    for custom in &config.custom_mod_profiles {
        let p = PathBuf::from(&custom.folder_path);
        if p.exists() && p.is_dir() && seen_roots.insert(p.to_string_lossy().to_lowercase()) {
            let backup = p.join("_disabled");
            let domain = known_nexus_game(&custom.game_name).map(|(d, _)| d.to_string());
            profiles.push(scan_profile(
                custom.id.clone(),
                custom.game_name.clone(),
                "folder",
                if domain.is_some() { "nexus" } else { "custom" },
                p,
                backup,
                domain,
                None,
                None,
                None,
                None,
            ));
        }
    }

    // Cache authoritative (root, backup, kind) tuples for IPC path validation
    {
        let mut guard = registered_profiles_lock()
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        guard.clear();
        for p in &profiles {
            guard.push((
                PathBuf::from(&p.root_path),
                PathBuf::from(&p.backup_path),
                p.kind.clone(),
            ));
        }
    }

    profiles
}

pub fn toggle_single_mod(
    root_path: &str,
    backup_path: &str,
    file_name: &str,
    enable: bool,
) -> Result<(), String> {
    let safe_name = validate_single_normal_filename(file_name)?;
    let (root, backup, reg_kind) = resolve_registered_profile(root_path, Some(backup_path))?;

    if is_protected_vanilla_entry(&root, safe_name) {
        return Err(format!(
            "{} est un module officiel protégé du jeu et ne peut pas être déplacé.",
            safe_name
        ));
    }
    if reg_kind == "gtav" && !is_gtav_mod_item(safe_name) {
        return Err(format!(
            "{} n'est pas reconnu comme fichier mod GTA V.",
            safe_name
        ));
    }

    fs::create_dir_all(&root)
        .map_err(|e| format!("Impossible de créer le dossier mods : {}", e))?;
    fs::create_dir_all(&backup)
        .map_err(|e| format!("Impossible de créer le dossier de sauvegarde : {}", e))?;

    let (src, dst) = if enable {
        (backup.join(safe_name), root.join(safe_name))
    } else {
        (root.join(safe_name), backup.join(safe_name))
    };

    if !src.exists() {
        return Err(format!("Fichier introuvable : {}", src.to_string_lossy()));
    }
    if is_symlink_or_junction(&src) {
        return Err("Lien symbolique ou jonction non pris en charge par sécurité.".to_string());
    }
    if dst.exists() {
        return Err(format!("Un fichier du même nom existe déjà : {}", safe_name));
    }

    fs::rename(&src, &dst).map_err(|e| {
        format!(
            "Impossible de déplacer {} (vérifie que le jeu est fermé) : {}",
            safe_name, e
        )
    })
}

pub fn set_vanilla_mode(
    root_path: &str,
    backup_path: &str,
    _kind: &str,
    vanilla: bool,
) -> Result<String, String> {
    let (root, backup, reg_kind) = resolve_registered_profile(root_path, Some(backup_path))?;
    fs::create_dir_all(&root)
        .map_err(|e| format!("Impossible de créer le dossier mods : {}", e))?;
    fs::create_dir_all(&backup)
        .map_err(|e| format!("Impossible de créer le dossier backup : {}", e))?;

    let mut moved = 0usize;

    if vanilla {
        let Ok(entries) = fs::read_dir(&root) else {
            return Err("Impossible de lire le dossier du jeu.".to_string());
        };
        for entry in entries.flatten() {
            let fname = entry.file_name().to_string_lossy().to_string();
            if fname.starts_with("_MonHub_")
                || fname == "_disabled"
                || fname.starts_with('.')
                || is_protected_vanilla_entry(&root, &fname)
            {
                continue;
            }
            let should_move = if reg_kind == "gtav" {
                is_gtav_mod_item(&fname)
            } else {
                true
            };
            if !should_move {
                continue;
            }
            let src = entry.path();
            if is_symlink_or_junction(&src) {
                continue;
            }
            let dst = backup.join(&fname);
            if !dst.exists() {
                fs::rename(&src, &dst).map_err(|e| {
                    format!(
                        "Impossible de déplacer {} (ferme le jeu d'abord) : {}",
                        fname, e
                    )
                })?;
                moved += 1;
            }
        }
        Ok(format!(
            "Mode Vanilla activé ! {} élément(s) mis de côté — prêt pour jouer en ligne.",
            moved
        ))
    } else {
        let Ok(entries) = fs::read_dir(&backup) else {
            return Ok("Aucun mod en réserve à réactiver.".to_string());
        };
        for entry in entries.flatten() {
            let fname = entry.file_name().to_string_lossy().to_string();
            if fname.starts_with('.') {
                continue;
            }
            let src = entry.path();
            if is_symlink_or_junction(&src) {
                continue;
            }
            let dst = root.join(&fname);
            if !dst.exists() {
                fs::rename(&src, &dst).map_err(|e| {
                    format!(
                        "Impossible de restaurer {} (ferme le jeu d'abord) : {}",
                        fname, e
                    )
                })?;
                moved += 1;
            }
        }
        Ok(format!("Mode Moddé réactivé ! {} mod(s) restauré(s).", moved))
    }
}

pub fn add_mod_file(root_path: &str, source_path: &str) -> Result<(), String> {
    let (root, _, _) = resolve_registered_profile(root_path, None)?;
    let src = Path::new(source_path);
    if !src.is_file() || is_symlink_or_junction(src) {
        return Err("Fichier mod introuvable ou invalide.".to_string());
    }
    fs::create_dir_all(&root)
        .map_err(|e| format!("Impossible de créer le dossier mods : {}", e))?;
    let fname = src
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| "Nom de fichier invalide.".to_string())?;
    let safe_name = validate_single_normal_filename(fname)?;
    if is_protected_vanilla_entry(&root, safe_name) {
        return Err("Impossible d'écraser un module officiel du jeu.".to_string());
    }
    let dst = root.join(safe_name);
    fs::copy(src, &dst).map_err(|e| format!("Erreur lors de la copie du mod : {}", e))?;
    Ok(())
}

pub fn open_folder_in_explorer(folder_path: &str) -> Result<(), String> {
    let p = Path::new(folder_path);
    if !p.exists() {
        // Only auto-create directories if they belong to a registered mod profile
        if resolve_registered_profile(folder_path, None).is_ok() {
            let _ = fs::create_dir_all(p);
        } else {
            return Err("Dossier introuvable sur le disque.".to_string());
        }
    }
    if !p.is_dir() {
        return Err("Le chemin indiqué n'est pas un dossier.".to_string());
    }
    Command::new("explorer.exe")
        .arg(p)
        .spawn()
        .map_err(|e| format!("Impossible d'ouvrir l'Explorateur : {}", e))?;
    Ok(())
}

pub fn delete_single_mod(mod_path: &str) -> Result<(), String> {
    let p = Path::new(mod_path);
    if !p.exists() {
        return Err("Mod introuvable sur le disque.".to_string());
    }
    if is_symlink_or_junction(p) {
        return Err("Suppression refusée sur un lien symbolique ou une jonction.".to_string());
    }
    let parent = p.parent().ok_or_else(|| "Chemin invalide.".to_string())?;
    let fname = p
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| "Nom de fichier invalide.".to_string())?;
    let safe_name = validate_single_normal_filename(fname)?;

    // Ensure the target is a direct child of a registered mod profile's root or backup dir
    let parent_key = normalize_path_key(parent);
    let mut matched = {
        let guard = registered_profiles_lock()
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        guard
            .iter()
            .find(|(r, b, _)| {
                normalize_path_key(r) == parent_key || normalize_path_key(b) == parent_key
            })
            .cloned()
    };
    if matched.is_none() {
        let cfg = crate::config::load_config();
        let _ = scan_mod_profiles(&cfg);
        let guard = registered_profiles_lock()
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        matched = guard
            .iter()
            .find(|(r, b, _)| {
                normalize_path_key(r) == parent_key || normalize_path_key(b) == parent_key
            })
            .cloned();
    }

    let (reg_root, _reg_backup, reg_kind) = matched.ok_or_else(|| {
        "Suppression refusée : ce chemin n'appartient pas à un profil mod.".to_string()
    })?;

    let is_in_root = normalize_path_key(&reg_root) == parent_key;
    if is_in_root {
        if safe_name.starts_with("_MonHub_")
            || safe_name == "_disabled"
            || safe_name.starts_with('.')
            || is_protected_vanilla_entry(&reg_root, safe_name)
        {
            return Err("Élément système ou officiel protégé : suppression refusée.".to_string());
        }
        if reg_kind == "gtav" && !is_gtav_mod_item(safe_name) {
            return Err("Fichier officiel GTA V protégé : suppression refusée.".to_string());
        }
    }

    if p.is_dir() {
        fs::remove_dir_all(p).map_err(|e| {
            format!(
                "Impossible de supprimer le dossier (ferme le jeu d'abord) : {}",
                e
            )
        })
    } else {
        fs::remove_file(p).map_err(|e| {
            format!(
                "Impossible de supprimer le fichier (ferme le jeu d'abord) : {}",
                e
            )
        })
    }
}

pub fn delete_all_mods(root_path: &str, backup_path: &str, _kind: &str) -> Result<String, String> {
    let (root, backup, reg_kind) = resolve_registered_profile(root_path, Some(backup_path))?;
    let mut removed = 0usize;

    if let Ok(entries) = fs::read_dir(&root) {
        for entry in entries.flatten() {
            let fname = entry.file_name().to_string_lossy().to_string();
            if fname.starts_with("_MonHub_")
                || fname == "_disabled"
                || fname.starts_with('.')
                || is_protected_vanilla_entry(&root, &fname)
            {
                continue;
            }
            let should_remove = if reg_kind == "gtav" {
                is_gtav_mod_item(&fname)
            } else {
                true
            };
            if !should_remove {
                continue;
            }
            let p = entry.path();
            if is_symlink_or_junction(&p) {
                continue;
            }
            let res = if p.is_dir() {
                fs::remove_dir_all(&p)
            } else {
                fs::remove_file(&p)
            };
            if res.is_ok() {
                removed += 1;
            }
        }
    }

    if let Ok(entries) = fs::read_dir(&backup) {
        for entry in entries.flatten() {
            let fname = entry.file_name().to_string_lossy().to_string();
            if fname.starts_with('.') {
                continue;
            }
            let p = entry.path();
            if is_symlink_or_junction(&p) {
                continue;
            }
            let res = if p.is_dir() {
                fs::remove_dir_all(&p)
            } else {
                fs::remove_file(&p)
            };
            if res.is_ok() {
                removed += 1;
            }
        }
    }

    Ok(format!("{} mod(s) supprimé(s) définitivement.", removed))
}
