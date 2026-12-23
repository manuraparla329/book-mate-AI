# BookMate AI — Smart Library Assistant Agent

BookMate AI is a full-stack university library assistant designed around one core guarantee:

> **When a requested book is unavailable, suggest similar available books and reserve a book ONLY after the student explicitly confirms. Never automatically reserve an alternative.**

## Features

- **Student Login** with `scrypt` password hashing, server-verified Bearer sessions, and 5 ready-to-use demo student accounts (`STU1001`–`STU1005`, password `library2026`).
- **Dashboard** displaying catalog totals, live available copy counts, active reservations, pending confirmations, recently added books, and popular categories.
- **Book Search & Catalog** filtering by title, author, category, ISBN, Book ID, and live availability.
- **Book Details** with full bibliographic data, shelf location, live copy counts, and similar available alternatives.
- **AI Library Assistant** implementing the full 8-step decision workflow with collapsible agent tool traces (`search_books`, `check_availability`, `recommend_similar_books`, `smart_book_finder`, `create_pending_request`). Works offline/free with its rule-based engine; optional server-side Gemini enhancement activates automatically if `GEMINI_API_KEY` is configured.
- **Smart Book Finder** curating sequenced reading paths (e.g., *"I am studying Data Science. Suggest books for beginners."*) with verified live availability and explicit confirmation before reserving.
- **My Reservations** with pending confirmations, active pickups, cancellation (which restores inventory atomically), borrowing history, and a verification log.

## Project Structure

```text
server.ts                           Express entry point (API + Vite middleware / static dist)
src/
  server/
    data/
      books.json                    25 sample university books across 14 categories
      students.json                 5 demo student accounts
      store.ts                      JSON store with atomic locking (MongoDB-ready repository)
    tools/
      libraryTools.ts               search_books, check_availability, reserve_book, recommend_similar_books, smart_book_finder
    services/
      authService.ts                scrypt hashing & Bearer session tokens
      agentService.ts               8-step agent workflow + optional Gemini phrasing
    middleware/auth.ts              requireAuth / optionalAuth middleware
    controllers/libraryController.ts REST handlers with strict validation & HTTP status codes
    routes/api.ts                   Express router
  components/                       Modular React UI views & dialogs
  api/client.ts                     Typed fetch API client
tests/
  runTests.ts                       Automated tests for TC1–TC8 + Smart Book Finder
```

## REST API Endpoints

| Method | Route | Description |
| :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Authenticate student and receive Bearer token |
| `GET` | `/api/books` | List catalog with optional `category` and `available` filters |
| `GET` | `/api/books/search?q=` | Search books by title, author, category, ISBN, or ID |
| `GET` | `/api/books/:id` | Book details, live availability, and similar available titles |
| `GET` | `/api/books/:id/availability` | Live copy count and availability status |
| `POST` | `/api/reservations` | Always blocked (`403 CONFIRMATION_REQUIRED`) |
| `POST` | `/api/reservations/request` | Create server-side `PENDING` confirmation request |
| `POST` | `/api/reservations/:id/confirm` | Explicitly confirm pending request and execute `reserve_book` |
| `POST` | `/api/reservations/:id/reject` | Decline pending request without altering inventory |
| `GET` | `/api/students/:id/reservations` | Retrieve authenticated student's reservations, pending requests, and logs |
| `DELETE` | `/api/reservations/:id` | Cancel confirmed reservation and restore copy count |
| `POST` | `/api/agent/chat` | Run the 8-step assistant workflow |
| `POST` | `/api/smart-finder` | Curate a study reading path with live availability |

## Running Locally

```bash
npm install
npm run dev      # Starts Express + Vite on http://localhost:3000
npm test         # Runs automated test suite (all 8 test cases + Smart Book Finder)
npm run build    # Builds client (dist/) and server (dist-server/server.js)
npm start        # Runs production build
```

## Migrating to MongoDB

All persistence is isolated behind `LibraryStore` in `src/server/data/store.ts`. To switch to MongoDB, configure `MONGODB_URI` in `.env` and replace the store methods with MongoDB queries using `findOneAndUpdate({ book_id, available_copies: { $gt: 0 } }, { $inc: { available_copies: -1 } })` inside a transaction to preserve atomic non-negative inventory guarantees.
