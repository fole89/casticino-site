// Il vecchio indirizzo dell'area riservata, casticino-monitori.fole89.workers.dev (fino al 18.12.2026): rimanda ogni pagina,
// calendari personali (.ics) compresi, allo stesso percorso del nuovo indirizzo. Pubblicato con «npx wrangler deploy -c vecchio.toml».
// 308 e non 301: i moduli inviati restano POST. Si può togliere quando nessuno usa più il vecchio indirizzo.
const NUOVO = "https://casticino.fole89.workers.dev";

export default {
  fetch(request) {
    const url = new URL(request.url);
    return Response.redirect(NUOVO + url.pathname + url.search, 308);
  },
};
