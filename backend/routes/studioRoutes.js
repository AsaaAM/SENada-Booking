const express = require('express');
const router = express.Router();
const studioController = require('../controllers/studioController');
const { verifyToken, requireAdmin, requireStudioAdmin } = require('../middleware/authMiddleware');

router.get('/', studioController.getAllStudios);
router.get('/filters', studioController.getStudioFilters);
router.get('/:id', studioController.getStudioById);
router.get('/:id/schedules', studioController.getStudioSchedules);

const upload = require('../middleware/uploadMiddleware');

// Upload studio images (admin utama & admin studio)
router.post('/upload', verifyToken, requireStudioAdmin, upload.array('images', 10), studioController.uploadImages);

// Admin studio management (tambah & hapus hanya admin utama; edit bisa admin utama atau admin studio miliknya)
router.post('/', verifyToken, requireAdmin, studioController.createStudio);
router.put('/:id', verifyToken, requireStudioAdmin, studioController.updateStudio);
router.delete('/:id', verifyToken, requireAdmin, studioController.deleteStudio);

module.exports = router;

