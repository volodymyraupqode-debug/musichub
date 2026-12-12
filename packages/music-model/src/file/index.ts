// MHD files (MUSIC_ENGINE.md §3.4b): the canonical writer, the reader and the file contract.
export {
  MHD_FILE_EXTENSION,
  MHD_FILE_EXTENSIONS,
  MHD_MAX_FILE_BYTES,
  MHD_MEDIA_TYPE,
  hasMhdFileExtension,
  isMhdContentCandidate,
} from './format.js';
export { parseDocument, type ParseError, type ParseErrorCode, type ParseResult } from './parse.js';
export {
  serializeDocument,
  type SerializeError,
  type SerializeErrorCode,
  type SerializeResult,
} from './serialize.js';
