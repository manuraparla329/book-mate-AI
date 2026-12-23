import {Router} from 'express';
import {
  blockDirectReservation,
  chatWithAgent,
  confirmReservation,
  deleteReservation,
  getBookAvailability,
  getBookById,
  getBooks,
  getDashboard,
  getMe,
  getSimilarBooks,
  getStudentReservations,
  listDemoAccounts,
  login,
  logout,
  rejectReservation,
  requestReservation,
  runSmartBookFinder,
  searchBooksHandler,
} from '../controllers/libraryController.ts';
import {optionalAuth, requireAuth} from '../middleware/auth.ts';

export const apiRouter = Router();

// Authentication
apiRouter.post('/auth/login', login);
apiRouter.post('/auth/logout', optionalAuth, logout);
apiRouter.get('/auth/me', requireAuth, getMe);
apiRouter.get('/auth/demo-accounts', listDemoAccounts);

// Dashboard
apiRouter.get('/dashboard', optionalAuth, getDashboard);

// Catalog & Search (note: /search must be declared before /:id)
apiRouter.get('/books', getBooks);
apiRouter.get('/books/search', searchBooksHandler);
apiRouter.get('/books/:id', getBookById);
apiRouter.get('/books/:id/availability', getBookAvailability);
apiRouter.get('/books/:id/similar', getSimilarBooks);

// Confirmation-enforced reservation routes
apiRouter.post('/reservations', optionalAuth, blockDirectReservation);
apiRouter.post('/reservations/request', requireAuth, requestReservation);
apiRouter.post('/reservations/:id/confirm', requireAuth, confirmReservation);
apiRouter.post('/reservations/:id/reject', requireAuth, rejectReservation);
apiRouter.delete('/reservations/:id', requireAuth, deleteReservation);

// Student reservations
apiRouter.get('/students/:id/reservations', requireAuth, getStudentReservations);

// AI Assistant & Smart Book Finder
apiRouter.post('/agent/chat', optionalAuth, chatWithAgent);
apiRouter.post('/smart-finder', runSmartBookFinder);
