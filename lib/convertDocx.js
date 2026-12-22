const mammoth = require('mammoth');

/**
 * Convert buffer file .docx jadi HTML. Gambar inline di-convert jadi base64 data URI
 * (ditangani belakangan oleh extractImages.js buat dipisah jadi file terpisah).
 */
async function convertDocxBufferToHtml(buffer) {
  const result = await mammoth.convertToHtml({ buffer }, {
    convertImage: mammoth.images.imgElement((image) =>
      image.read('base64').then((imageBuffer) => ({
        src: `data:${image.contentType};base64,${imageBuffer}`
      }))
    )
  });
  return { html: result.value, warnings: result.messages };
}

module.exports = { convertDocxBufferToHtml };
