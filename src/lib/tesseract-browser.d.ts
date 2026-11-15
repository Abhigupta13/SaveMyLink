/**
 * Browser build of tesseract.js. It is a script (module.exports), not ESM.
 * Webpack rejects the .esm.min.js file because the package is marked CommonJS.
 */
declare module 'tesseract.js/dist/tesseract.min.js' {
  const tess: {
    createWorker: typeof import('tesseract.js').createWorker;
    OEM: typeof import('tesseract.js').OEM;
  };
  export default tess;
}
