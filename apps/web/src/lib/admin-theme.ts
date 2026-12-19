// Light / dark mode for the admin dashboard.
// The chosen mode is stored in the browser (localStorage). With no choice saved, the device setting is used.

export const THEME_KEY = "bitego-theme";

// Runs in <head> before the page paints, so there is no light flash for dark-mode users.
export const THEME_INIT_SCRIPT = `(function(){var d=false;try{var s=localStorage.getItem("${THEME_KEY}");d=s?s==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches}catch(e){}var r=document.documentElement;r.classList.toggle("dark",d);r.dataset.theme=d?"dark":"light";r.style.colorScheme=d?"dark":"light"})();`;

export type Theme = "light" | "dark";

export function applyTheme(theme: Theme) {
  const r = document.documentElement;
  r.classList.toggle("dark", theme === "dark");
  r.dataset.theme = theme;
  r.style.colorScheme = theme;
}

export function saveTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Private mode or blocked storage: the choice just lasts until the page is closed.
  }
}

export function hasSavedTheme(): boolean {
  try {
    return localStorage.getItem(THEME_KEY) !== null;
  } catch {
    return false;
  }
}
