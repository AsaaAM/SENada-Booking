const express = require('express');
const router = express.Router();
const studioAdminController = require('../controllers/studioAdminController');
const { verifyToken, requireStudioAdmin } = require('../middleware/authMiddleware');

// Dashboard & Statistik Khusus Studio
router.get('/dashboard', verifyToken, requireStudioAdmin, studioAdminController.getStudioDashboard);

// Konfirmasi & Penolakan Pemesanan / Pembayaran Khusus Studio
router.put('/bookings/:id/approve', verifyToken, requireStudioAdmin, studioAdminController.approveStudioBooking);
router.put('/bookings/:id/reject', verifyToken, requireStudioAdmin, studioAdminController.rejectStudioBooking);

// Kelola Ruangan (Rooms) Khusus Studio
router.get('/rooms', verifyToken, requireStudioAdmin, studioAdminController.getStudioRooms);
router.post('/rooms', verifyToken, requireStudioAdmin, studioAdminController.createStudioRoom);
router.put('/rooms/:roomId', verifyToken, requireStudioAdmin, studioAdminController.updateStudioRoom);
router.delete('/rooms/:roomId', verifyToken, requireStudioAdmin, studioAdminController.deleteStudioRoom);

module.exports = router;
