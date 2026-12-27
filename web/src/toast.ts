/** Shows a short message at the top of the app (rendered by App). */
export function toast(msg: string) {
  window.dispatchEvent(new CustomEvent('ff-toast', { detail: msg }));
}
