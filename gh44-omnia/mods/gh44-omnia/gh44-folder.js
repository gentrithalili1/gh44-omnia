// Where gh44-omnia lives and where the gh44 repos (gh44-brain, gh44-theme) get cloned. Pure.

// A gallery install copies the mods into Herdr's home, so there is no checkout; the repos go here.
export const GALLERY_REPOS_FOLDER = ".herdr/gh44";

// The gh44-omnia checkout, from where its install.sh links this mod
// (<checkout>/gh44-omnia/mods/gh44-omnia). null: not linked from a checkout.
/** @param {string | null} linkTarget @returns {string | null} */
export function getCheckoutFolder(linkTarget) {
  const match = linkTarget?.trim().replace(/\\/g, "/").match(/^(.+)\/gh44-omnia\/mods\/gh44-omnia\/?$/);
  return match ? match[1] : null;
}

// Next to the checkout, where install.sh looks for them; without one, in the home folder.
/** @param {{ linkTarget: string | null, home: string }} params @returns {string} */
export function getGh44ReposFolder({ linkTarget, home }) {
  const checkout = getCheckoutFolder(linkTarget);
  return checkout ? checkout.replace(/\/[^/]+$/, "") : `${home}/${GALLERY_REPOS_FOLDER}`;
}
