/** The server is not on a network: the page calls it. */
export const createServer = (answer) => ({ answer, on() { return this; } });
