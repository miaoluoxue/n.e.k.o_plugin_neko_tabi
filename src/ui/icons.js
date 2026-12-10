// Creates decorative images from the vendored Tabler icon set.
export function uiIcon(name, className = 'ui-icon') {
  const img = document.createElement('img');
  img.src = `assets/ui/icons/tabler/${name}.svg`;
  img.className = className;
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.draggable = false;
  return img;
}
