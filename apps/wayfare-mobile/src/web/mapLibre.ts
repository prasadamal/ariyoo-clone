type Library = typeof import('maplibre-gl');
type MapWindow = Window & { wayfareMap?: Library };

let loading: Promise<Library> | null = null;

/** The map's code (1.5 MB): fetched the first time a map is shown, kept by the offline helper after that. */
export function loadMapLibre(): Promise<Library> {
  const ready = (window as MapWindow).wayfareMap;
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<Library>((resolve, reject) => {
    const base = `${process.env.EXPO_PUBLIC_WEB_BASE_URL ?? ''}/map/`;
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = `${base}maplibre-gl.css`;
    const script = document.createElement('script');
    script.type = 'module';
    script.src = `${base}start.js`;
    window.addEventListener('wayfare-map', () => resolve((window as MapWindow).wayfareMap as Library), { once: true });
    script.onerror = () => {
      loading = null; // no signal: tried again the next time
      script.remove();
      reject(new Error('The map could not be loaded.'));
    };
    document.head.append(style, script);
  });
  return loading;
}
