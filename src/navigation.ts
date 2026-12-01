import { shell } from "electron";

const externalProtocols = new Set(["http:", "https:", "mailto:"]);

const parseUrl = (targetUrl: string) => {
  try {
    return new URL(targetUrl);
  } catch {
    return null;
  }
};

export const getUrlOrigin = (targetUrl: string) => {
  return parseUrl(targetUrl)?.origin ?? null;
};

/** The window only ever shows the SERLP app; every other address opens in the browser. */
export const isAllowedAppNavigation = (
  targetUrl: string,
  appOrigin: string
) => {
  return getUrlOrigin(targetUrl) === appOrigin;
};

/**
 * The address to open for a SERLP page, e.g. a start screen or a link that
 * opens in a new window. It names the page twice, /selling/pos#/selling/pos:
 * web builds before the desktop router change route by the part after "#" and
 * newer ones by the path, so either opens the right page. The "#" part can go
 * once production routes by path.
 */
export const toAppPageUrl = (targetUrl: string) => {
  const target = parseUrl(targetUrl);

  if (!target || target.pathname === "/" || target.hash) {
    return targetUrl;
  }

  const route = `${target.pathname}${target.search}`;

  return `${target.origin}${route}#${route}`;
};

export const openExternalUrl = async (targetUrl: string) => {
  const parsedUrl = parseUrl(targetUrl);

  if (!parsedUrl || !externalProtocols.has(parsedUrl.protocol)) {
    return;
  }

  await shell.openExternal(parsedUrl.toString());
};
