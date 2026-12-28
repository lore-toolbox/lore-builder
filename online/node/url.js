const BASE = new URL("..", import.meta.url).href;
/** The files of the program are in /app. */
export const fileURLToPath = (url) => `/app/${decodeURIComponent(new URL(url).href.slice(BASE.length))}`;
