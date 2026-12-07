const multer = require('multer');
const AppError = require('../utils/AppError');

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new AppError('Only JPEG, PNG, and WebP images are permitted.', 400, 'INVALID_IMAGE_TYPE'));
    }
    return cb(null, true);
  },
});

function detectImageSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function verifyImageMagicBytes(req, _res, next) {
  if (!req.file) {
    return next(new AppError('Please upload a reference image file.', 400, 'IMAGE_REQUIRED'));
  }
  const detected = detectImageSignature(req.file.buffer);
  if (!detected) {
    return next(
      new AppError(
        'Uploaded file does not match a valid JPEG, PNG, or WebP image signature.',
        400,
        'INVALID_IMAGE_SIGNATURE'
      )
    );
  }
  req.file.detectedMime = detected;
  return next();
}

module.exports = {
  uploadSingleImage: upload.single('image'),
  verifyImageMagicBytes,
  detectImageSignature,
};
