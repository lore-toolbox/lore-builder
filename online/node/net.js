export const isIP = (text) => (/^\d+(\.\d+){3}$/.test(text) ? 4 : /^[\da-f:.]*:[\da-f:.]*$/i.test(text) ? 6 : 0);
/** There is only one visitor, the page itself. */
export class BlockList { addAddress() {} addRange() {} addSubnet() {} check() { return true; } }
