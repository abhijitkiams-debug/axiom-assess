import { NextResponse } from "next/server";

/** A sealed picture, opened for someone who may see it: shown, never kept by the browser, and unable to run anything. */
export const picture = (bytes: Uint8Array) => new NextResponse(bytes as Uint8Array<ArrayBuffer>, {
  headers: {
    "content-type": "image/jpeg",
    "content-disposition": "inline",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "sandbox; default-src 'none'",
  },
});
