import { useMemo, useState } from "react";
import { CalendarClock, ExternalLink, Gift, RefreshCw, Sparkles } from "lucide-react";
import type { FreeGameOffer } from "../types";

interface FreeGamesViewProps {
  offers: FreeGameOffer[];
  loading: boolean;
  searchQuery: string;
  browserName: string;
  onRefresh: () => void;
  onClaimOffer: (offer: FreeGameOffer) => void;
}

function formatOfferDate(raw?: string | null): string | null {
  if (!raw) return null;
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return raw;
  return new Date(parsed).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function storeBadgeStyle(store: string): string {
  switch (store) {
    case "Epic Games":
      return "bg-zinc-200/20 text-zinc-100 ring-white/25";
    case "Steam":
      return "bg-sky-500/20 text-sky-300 ring-sky-500/30";
    case "GOG":
      return "bg-purple-500/20 text-purple-300 ring-purple-500/30";
    case "Ubisoft":
      return "bg-blue-500/20 text-blue-300 ring-blue-500/30";
    default:
      return "bg-emerald-500/20 text-emerald-300 ring-emerald-500/30";
  }
}

export function FreeGamesView({
  offers,
  loading,
  searchQuery,
  browserName,
  onRefresh,
  onClaimOffer,
}: FreeGamesViewProps) {
  const [selectedStore, setSelectedStore] = useState<string>("ALL");

  const stores = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of offers) {
      map.set(o.store, (map.get(o.store) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [offers]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return offers.filter((o) => {
      const matchesStore = selectedStore === "ALL" || o.store === selectedStore;
      const matchesQuery =
        !q ||
        o.title.toLowerCase().includes(q) ||
        o.store.toLowerCase().includes(q) ||
        o.description.toLowerCase().includes(q);
      return matchesStore && matchesQuery;
    });
  }, [offers, selectedStore, searchQuery]);

  const activeOffers = filtered.filter((o) => o.status === "active");
  const upcomingOffers = filtered.filter((o) => o.status === "upcoming");

  return (
    <div className="space-y-6 pb-10">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-500/20 bg-gradient-to-r from-emerald-950/50 via-[#121a20] to-[#121622] p-5">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-600/30">
            <Gift className="h-6 w-6 text-white" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Jeux gratuits du moment</h2>
            <p className="text-xs text-slate-400">
              Offres gratuites en direct sur Epic Games, Steam, GOG, Ubisoft &amp; PC — s&apos;ouvrent
              dans {browserName}
            </p>
          </div>
        </div>

        <button
          onClick={onRefresh}
          disabled={loading}
          className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-500 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Actualiser les offres
        </button>
      </div>

      {/* Store Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setSelectedStore("ALL")}
          className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
            selectedStore === "ALL"
              ? "bg-emerald-500 text-slate-950 shadow"
              : "bg-white/5 text-slate-300 hover:bg-white/10"
          }`}
        >
          Tous ({offers.length})
        </button>
        {stores.map(([store, count]) => (
          <button
            key={store}
            onClick={() => setSelectedStore(store)}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              selectedStore === store
                ? "bg-emerald-500 text-slate-950 shadow"
                : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            {store} ({count})
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex py-16 items-center justify-center text-sm text-slate-400">
          Recherche des jeux gratuits en cours...
        </div>
      ) : activeOffers.length === 0 && upcomingOffers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 p-10 text-center text-xs text-slate-400">
          Aucune offre gratuite trouvée pour le moment. Clique sur Actualiser pour réessayer.
        </div>
      ) : (
        <>
          {/* Active Free Games */}
          {activeOffers.length > 0 && (
            <section>
              <div className="mb-3 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                  Gratuits en ce moment ({activeOffers.length})
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {activeOffers.map((offer) => {
                  const endLabel = formatOfferDate(offer.endDate);
                  return (
                    <div
                      key={offer.id}
                      tabIndex={0}
                      role="button"
                      data-gamepad-focusable="true"
                      onClick={() => onClaimOffer(offer)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onClaimOffer(offer);
                        }
                      }}
                      className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#121622] transition-all duration-200 hover:-translate-y-1 hover:border-emerald-400/50 hover:shadow-xl hover:shadow-emerald-950/40"
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                        {offer.imageUrl ? (
                          <img
                            src={offer.imageUrl}
                            alt={offer.title}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <Gift className="h-10 w-10 text-emerald-400/30" />
                          </div>
                        )}

                        <span
                          className={`absolute left-2.5 top-2.5 rounded-lg px-2 py-0.5 text-[10px] font-bold backdrop-blur-md ring-1 ${storeBadgeStyle(
                            offer.store
                          )}`}
                        >
                          {offer.store}
                        </span>

                        <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5 rounded-lg bg-black/75 px-2 py-0.5 text-[10px] font-bold backdrop-blur-md">
                          {offer.originalPrice && (
                            <span className="text-slate-400 line-through">
                              {offer.originalPrice}
                            </span>
                          )}
                          <span className="text-emerald-400">GRATUIT</span>
                        </div>
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-4">
                        <div>
                          <h4 className="line-clamp-1 text-sm font-bold text-white" title={offer.title}>
                            {offer.title}
                          </h4>
                          {offer.description && (
                            <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">
                              {offer.description}
                            </p>
                          )}
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/8 pt-3">
                          <span className="truncate text-[10px] text-slate-400">
                            {endLabel ? `Jusqu'au ${endLabel}` : "Offre limitée"}
                          </span>
                          <span className="flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white transition group-hover:bg-emerald-500">
                            Récupérer
                            <ExternalLink className="h-3 w-3" />
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Upcoming Free Games (Epic Games next week) */}
          {upcomingOffers.length > 0 && (
            <section>
              <div className="mb-3 flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-amber-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Bientôt gratuits ({upcomingOffers.length})
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {upcomingOffers.map((offer) => {
                  const startLabel = formatOfferDate(offer.endDate);
                  return (
                    <div
                      key={offer.id}
                      onClick={() => onClaimOffer(offer)}
                      className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-amber-500/20 bg-[#121622]/80 transition hover:border-amber-400/50"
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                        {offer.imageUrl && (
                          <img
                            src={offer.imageUrl}
                            alt={offer.title}
                            loading="lazy"
                            className="h-full w-full object-cover opacity-85 transition-transform duration-300 group-hover:scale-105"
                          />
                        )}
                        <span className="absolute left-2.5 top-2.5 rounded-lg bg-amber-500/90 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                          Bientôt • {offer.store}
                        </span>
                      </div>
                      <div className="p-3.5">
                        <h4 className="truncate text-sm font-bold text-white">{offer.title}</h4>
                        <p className="mt-1 text-[11px] text-amber-300/90">
                          {startLabel ? `Disponible le ${startLabel}` : "Semaine prochaine"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
