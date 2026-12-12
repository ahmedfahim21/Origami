/**
 * The extension's identity. Pinning its public key in the manifest fixes its id
 * wherever it's loaded from, so the server can refuse everyone else: any site
 * open in the browser could otherwise call localhost and spend the Sarvam key.
 */
export const EXTENSION_PUBLIC_KEY =
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAjJtAxlPIMGL79aCnlASdUHX4/n4lwH2hK6mNnaZbbj5mc+sA+DHJkzki+FqRsFOKKITI88ASOlHE3hqWcwkIKGtRLU8jjd4IzyciXpje5n45rfwtr+KAhBcEJka4xTy9ub68LJwkVWDcfYWJStsD2KieSnyFvysf1kFN3tO5jlBudLEtipQluVSvysSBCOaxmXgTZcXOmnJYl/lYiCnSnnEtZN8g15MCbJsMkFNwkpDOTW6h+gTGgv2XfY0ir32eKo5WJBmEY/pH/Pq5Ol1HkXLRWdWXGh81P10oUSBbjSj455Ss7ed2OWwkCnIxommBYuRishx0xsxaT2QsNE+s8wIDAQAB";

/** The id Chrome derives from that key. */
export const EXTENSION_ID = "cflddnhbigonbjlgaacbmiefbgopmmmp";

/** Where the server runs. 127.0.0.1 keeps it off the local network. */
export const API_URL = "http://127.0.0.1:4747";
