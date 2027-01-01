// Imported by the server layout and run before npm builds. Route guards alone
// cannot protect the artwork and fonts in a deployed static media directory.
if (process.env.VERCEL === "1" || process.env.VERCEL_ENV) {
  throw new Error("Hosted builds are on hold pending guild artwork clearance.");
}
