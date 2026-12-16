// MHD files (MUSIC_ENGINE.md §3.4b): the canonical writer, the reader, "save as copy" and the file
// contract.
export {
  copyDocumentWithNewId,
  type CopyDocumentErrorCode,
  type CopyDocumentResult,
} from './copy.js';
export {
  MHD_FILE_EXTENSION,
  MHD_FILE_EXTENSIONS,
  MHD_MAX_FILE_BYTES,
  MHD_MEDIA_TYPE,
  hasMhdFileExtension,
  isMhdContentCandidate,
} from './format.js';
export { MHD_MAX_NESTING_DEPTH } from './structure.js';
export { parseDocument, type ParseError, type ParseErrorCode, type ParseResult } from './parse.js';
export {
  serializeDocument,
  type SerializeError,
  type SerializeErrorCode,
  type SerializeResult,
} from './serialize.js';
