// Synthetic world: open spaces, and the repos folder Settings › New work names. No real names.
export const REPOS_FOLDER = "~/Code";
export const HUES = ["sky", "lavender", "ochre", "clay", "seafoam", "sage", "rose"];

export const makeSpaces = () => [
  { id: "storefront", name: "storefront", branch: "main", hue: "seafoam", folder: "~/Code/shop/storefront",
    agents: [
      { id: "a1", name: "Checkout redesign", state: "working", kids: [
        { id: "a2", name: "1 · cart-summary", state: "done" }, { id: "a3", name: "2 · payment-form", state: "needs", ago: "6m" }, { id: "a4", name: "3 · address-step", state: "working" }] },
      { id: "a5", name: "Fix footer links", state: "idle", kids: [] }],
    terms: [{ id: "t1", name: "dev-server", port: ":5173" }] },
  { id: "billing-api", name: "billing-api", branch: "main", hue: "rose", folder: "~/Code/shop/billing-api",
    agents: [{ id: "b1", name: "Invoice export", state: "working", kids: [{ id: "b2", name: "1 · csv-writer", state: "working" }] }], terms: [] },
  { id: "design-docs", name: "design-docs", branch: "main", hue: "sage", folder: "~/Code/lab/design-docs",
    agents: [{ id: "c1", name: "Review color tokens", state: "done", kids: [] }], terms: [] },
];

// Newest commit first.
export const REPOS = [
  { name: "storefront", group: "shop", when: "now" },
  { name: "billing-api", group: "shop", when: "9m" },
  { name: "design-docs", group: "lab", when: "18m" },
  { name: "search-api", group: "shop", when: "2h" },
  { name: "icon-set", group: "lab", when: "5h" },
  { name: "mobile-app", group: "shop", when: "1d" },
  { name: "email-templates", group: "shop", when: "3d" },
  { name: "build-cache", group: "lab", when: "4d" },
  { name: "shipping-rates", group: "shop", when: "3w" },
  { name: "type-notes", group: "lab", when: "2mo" },
];
