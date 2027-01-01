/** The logo of the page. Rejects if it cannot be loaded, or if its server does not let another page read it. */
export async function loadLogo(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  // Without it the browser would draw a picture of another site, and then refuse to give out the whole canvas.
  image.crossOrigin = 'anonymous';
  image.src = url;
  try {
    await image.decode();
  } catch (cause) {
    const why =
      'If it is from another site, its server has to send "Access-Control-Allow-Origin". ' +
      'If this page has a Content-Security-Policy, "img-src" has to allow the address';
    throw new Error(`picture: the logo ${url.slice(0, 200)} could not be loaded. ${why}`, { cause });
  }
  if (!image.naturalWidth) {
    throw new Error(`picture: the logo ${url.slice(0, 200)} has no size. An SVG needs "width" and "height"`);
  }
  return image;
}
