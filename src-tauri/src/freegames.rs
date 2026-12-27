use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::os::windows::process::CommandExt;
use std::process::Command;

const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FreeGameOffer {
    pub id: String,
    pub title: String,
    pub description: String,
    pub store: String,
    pub image_url: Option<String>,
    pub claim_url: String,
    pub status: String, // "active" | "upcoming"
    pub original_price: Option<String>,
    pub end_date: Option<String>,
}

fn normalize_title(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}

fn fetch_json(url: &str) -> Option<serde_json::Value> {
    let out = Command::new("curl.exe")
        .args([
            "-sSL",
            "--max-time",
            "8",
            "-A",
            "MonHubLauncher/1.0",
            url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    serde_json::from_slice::<serde_json::Value>(&out.stdout).ok()
}

fn fetch_epic_free_games() -> Vec<FreeGameOffer> {
    let mut results = Vec::new();
    let url = "https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=fr&country=FR&allowCountries=FR";
    let Some(json) = fetch_json(url) else {
        return results;
    };

    let Some(elements) = json
        .get("data")
        .and_then(|d| d.get("Catalog"))
        .and_then(|c| c.get("searchStore"))
        .and_then(|s| s.get("elements"))
        .and_then(|e| e.as_array())
    else {
        return results;
    };

    for el in elements {
        let Some(title) = el.get("title").and_then(|v| v.as_str()) else {
            continue;
        };
        if title.to_lowercase().contains("mystery game") {
            continue;
        }

        let promos = el.get("promotions");
        let active_offer = promos
            .and_then(|p| p.get("promotionalOffers"))
            .and_then(|a| a.as_array())
            .and_then(|arr| arr.first())
            .and_then(|g| g.get("promotionalOffers"))
            .and_then(|a| a.as_array())
            .and_then(|arr| arr.first());

        let upcoming_offer = promos
            .and_then(|p| p.get("upcomingPromotionalOffers"))
            .and_then(|a| a.as_array())
            .and_then(|arr| arr.first())
            .and_then(|g| g.get("promotionalOffers"))
            .and_then(|a| a.as_array())
            .and_then(|arr| arr.first());

        let (status, end_date) = if let Some(off) = active_offer {
            let discount = off
                .get("discountSetting")
                .and_then(|d| d.get("discountPercentage"))
                .and_then(|p| p.as_u64())
                .unwrap_or(100);
            if discount != 0 {
                continue;
            }
            (
                "active".to_string(),
                off.get("endDate").and_then(|v| v.as_str()).map(|s| s.to_string()),
            )
        } else if let Some(off) = upcoming_offer {
            let discount = off
                .get("discountSetting")
                .and_then(|d| d.get("discountPercentage"))
                .and_then(|p| p.as_u64())
                .unwrap_or(100);
            if discount != 0 {
                continue;
            }
            (
                "upcoming".to_string(),
                off.get("startDate").and_then(|v| v.as_str()).map(|s| s.to_string()),
            )
        } else {
            continue;
        };

        let description = el
            .get("description")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        let mut image_url: Option<String> = None;
        if let Some(images) = el.get("keyImages").and_then(|v| v.as_array()) {
            for preferred in ["OfferImageWide", "DieselStoreFrontWide", "Thumbnail"] {
                if let Some(img) = images.iter().find(|i| {
                    i.get("type").and_then(|t| t.as_str()) == Some(preferred)
                }) {
                    if let Some(u) = img.get("url").and_then(|v| v.as_str()) {
                        image_url = Some(u.to_string());
                        break;
                    }
                }
            }
            if image_url.is_none() {
                image_url = images
                    .first()
                    .and_then(|i| i.get("url"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
            }
        }

        let slug = el
            .get("catalogNs")
            .and_then(|n| n.get("mappings"))
            .and_then(|m| m.as_array())
            .and_then(|arr| arr.first())
            .and_then(|m| m.get("pageSlug"))
            .and_then(|v| v.as_str())
            .or_else(|| el.get("productSlug").and_then(|v| v.as_str()))
            .or_else(|| el.get("urlSlug").and_then(|v| v.as_str()))
            .unwrap_or("");

        let claim_url = if !slug.is_empty() {
            format!(
                "https://store.epicgames.com/fr/p/{}",
                slug.trim_end_matches("/home")
            )
        } else {
            "https://store.epicgames.com/fr/free-games".to_string()
        };

        let original_price = el
            .get("price")
            .and_then(|p| p.get("totalPrice"))
            .and_then(|tp| tp.get("fmtPrice"))
            .and_then(|fp| fp.get("originalPrice"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty() && *s != "0")
            .map(|s| s.to_string());

        let id = el
            .get("id")
            .and_then(|v| v.as_str())
            .map(|s| format!("epic-free-{}", s))
            .unwrap_or_else(|| format!("epic-free-{}", normalize_title(title)));

        results.push(FreeGameOffer {
            id,
            title: title.to_string(),
            description,
            store: "Epic Games".to_string(),
            image_url,
            claim_url,
            status,
            original_price,
            end_date,
        });
    }

    results
}

fn detect_store_name(platforms: &str, url: &str) -> String {
    let p = platforms.to_lowercase();
    let u = url.to_lowercase();
    if p.contains("epic") || u.contains("epicgames") {
        "Epic Games".to_string()
    } else if p.contains("steam") || u.contains("steampowered") {
        "Steam".to_string()
    } else if p.contains("gog") || u.contains("gog.com") {
        "GOG".to_string()
    } else if p.contains("ubisoft") || u.contains("ubisoft") {
        "Ubisoft".to_string()
    } else if p.contains("itch") || u.contains("itch.io") {
        "Itch.io".to_string()
    } else {
        "PC".to_string()
    }
}

fn fetch_gamerpower_giveaways() -> Vec<FreeGameOffer> {
    let mut results = Vec::new();
    let url = "https://www.gamerpower.com/api/giveaways?platform=pc&type=game";
    let Some(json) = fetch_json(url) else {
        return results;
    };
    let Some(items) = json.as_array() else {
        return results;
    };

    for item in items.iter().take(40) {
        let Some(raw_title) = item.get("title").and_then(|v| v.as_str()) else {
            continue;
        };
        let title = raw_title
            .replace("Giveaway", "")
            .replace("(Epic Games)", "")
            .replace("(Steam)", "")
            .replace("(GOG)", "")
            .replace("(PC)", "")
            .trim()
            .to_string();

        let claim_url = item
            .get("open_giveaway_url")
            .or_else(|| item.get("gamerpower_url"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        if claim_url.is_empty() {
            continue;
        }

        let platforms = item
            .get("platforms")
            .and_then(|v| v.as_str())
            .unwrap_or("PC");
        let store = detect_store_name(platforms, &claim_url);

        let description = item
            .get("description")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let image_url = item
            .get("image")
            .or_else(|| item.get("thumbnail"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        let original_price = item
            .get("worth")
            .and_then(|v| v.as_str())
            .filter(|s| *s != "N/A" && !s.is_empty())
            .map(|s| s.to_string());
        let end_date = item
            .get("end_date")
            .and_then(|v| v.as_str())
            .filter(|s| *s != "N/A" && !s.is_empty())
            .map(|s| s.to_string());
        let id = item
            .get("id")
            .and_then(|v| v.as_u64())
            .map(|n| format!("gp-{}", n))
            .unwrap_or_else(|| format!("gp-{}", normalize_title(&title)));

        results.push(FreeGameOffer {
            id,
            title,
            description,
            store,
            image_url,
            claim_url,
            status: "active".to_string(),
            original_price,
            end_date,
        });
    }

    results
}

pub fn get_free_games() -> Vec<FreeGameOffer> {
    let mut offers = Vec::new();
    let mut seen_titles: HashSet<String> = HashSet::new();

    // Epic official promotions first (includes both active & upcoming)
    for offer in fetch_epic_free_games() {
        let key = format!("{}:{}", offer.status, normalize_title(&offer.title));
        if seen_titles.insert(key) {
            offers.push(offer);
        }
    }

    // GamerPower multi-store PC giveaways (Steam, GOG, Epic, Ubisoft, Itch.io)
    for offer in fetch_gamerpower_giveaways() {
        let key = format!("{}:{}", offer.status, normalize_title(&offer.title));
        if seen_titles.insert(key) {
            offers.push(offer);
        }
    }

    offers
}
