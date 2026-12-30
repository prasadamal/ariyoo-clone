/** Only a browser makes photos ready before they are saved (readyFile.web.ts): on a phone there is nothing to wait for. */
export const readyFile = async (uri: string): Promise<string> => uri;
