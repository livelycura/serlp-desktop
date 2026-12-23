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

export const openExternalUrl = async (targetUrl: string) => {
  const parsedUrl = parseUrl(targetUrl);

  if (!parsedUrl || !externalProtocols.has(parsedUrl.protocol)) {
    return;
  }

  await shell.openExternal(parsedUrl.toString());
};
