const MAX_REQUEST_PHOTOS = 5;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_PHOTO_BASE64_LENGTH = 4 * Math.ceil(MAX_PHOTO_BYTES / 3);

function getPhotoMimeType(photo) {
   if (!Buffer.isBuffer(photo)) {
      return null;
   }
   if (photo.length >= 3 && photo[0] === 0xff && photo[1] === 0xd8 && photo[2] === 0xff) {
      return 'image/jpeg';
   }
   if (photo.length >= 8 && photo.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
      return 'image/png';
   }
   if (photo.length >= 6 && (photo.toString('ascii', 0, 6) === 'GIF87a' || photo.toString('ascii', 0, 6) === 'GIF89a')) {
      return 'image/gif';
   }
   if (photo.length >= 12 && photo.toString('ascii', 0, 4) === 'RIFF' && photo.toString('ascii', 8, 12) === 'WEBP') {
      return 'image/webp';
   }
   return null;
}

function decodePhotoDataUrl(value) {
   if (typeof value !== 'string') {
      return {error: 'Each photo must be a JPEG, PNG, GIF, or WebP image.'};
   }

   const match = /^data:(image\/(?:jpeg|png|gif|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
   if (!match) {
      return {error: 'Each photo must be a JPEG, PNG, GIF, or WebP image.'};
   }

   const encoded = match[2];
   if (encoded.length % 4 !== 0 || encoded.length > MAX_PHOTO_BASE64_LENGTH) {
      return {error: 'Each photo must be no larger than 5 MB.'};
   }

   const photo = Buffer.from(encoded, 'base64');
   if (photo.length === 0 || photo.length > MAX_PHOTO_BYTES || photo.toString('base64') !== encoded) {
      return {error: 'Each photo must contain valid image data and be no larger than 5 MB.'};
   }

   if (getPhotoMimeType(photo) !== match[1]) {
      return {error: 'The photo content does not match its image format.'};
   }

   return {photo};
}

module.exports = {
   MAX_REQUEST_PHOTOS,
   decodePhotoDataUrl,
   getPhotoMimeType
};
