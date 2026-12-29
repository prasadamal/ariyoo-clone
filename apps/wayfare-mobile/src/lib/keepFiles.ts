import { canCopyToGallery, copyFilesToGallery } from './saveToGallery';

/** Covers and clips are kept in the gallery before journals are removed. In a browser: keepFiles.web.ts. */
export const canKeepFiles = canCopyToGallery;
/** Copies these files there. Answers how many it kept; never throws. */
export const keepFiles = copyFilesToGallery;
