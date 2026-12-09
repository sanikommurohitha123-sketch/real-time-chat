# Real-Time Chat Application

A full-stack real-time messaging application built with the MERN stack (**MongoDB, Express.js, React with TypeScript, Node.js**) and **Socket.IO**. Users can sign up, chat one-on-one or in groups, see who is online, watch live typing indicators, track message delivery and read receipts, share images and file attachments, and search across users and conversations.

---

## Key Features

- **Authentication**: User registration and login with `bcryptjs` password hashing and JWT tokens used for both REST endpoints and Socket.IO connections.
- **One-to-One & Group Messaging**: Instant messaging over Socket.IO rooms, along with group creation, member management (add/remove/leave), group editing, and admin group deletion.
- **Presence & Typing Indicators**: Live online/offline dots with `lastSeen` timestamps backed by active socket tracking, plus typing indicators for both direct chats and groups.
- **Delivery & Read Receipts**: Single tick (`✓`) when sent, double tick (`✓✓`) when delivered, and blue double tick when read—plus automatic delivery sync when an offline user comes back online.
- **Images & File Attachments**: Authenticated file uploads (images and documents like PDF, DOCX, TXT, CSV, ZIP, etc.) with inline image previews, a full-screen lightbox, and downloadable file cards.
- **Search**: Real-time filtering for users and groups, plus debounced search across historical messages.
- **Reconnection Safety**: Outgoing messages carry a `clientMessageId` backed by MongoDB partial unique indexes so temporary disconnects and automatic Socket.IO retries never create duplicate messages.
- **Responsive Design**: Split-pane layout on desktop and a clean single-pane view with a back button on mobile screens.

---

## Project Structure

```text
real-time-chat/
├── .env.example              # Reference list of all backend & frontend env variables
├── README.md
├── backend/                  # Express API, MongoDB models, Multer uploads & Socket.IO
│   ├── .env.example
│   ├── config/db.js          # MongoDB connection setup
│   ├── controllers/          # Route handlers for auth, messages, groups & group messages
│   ├── middleware/           # JWT auth guard, security headers, rate limiter, error handler
│   ├── models/               # Mongoose schemas with compound & deduplication indexes
│   ├── routes/               # API route definitions & file upload route
│   ├── sockets/              # Socket.IO event handlers & in-memory presence store
│   ├── test/                 # End-to-end API + Socket.IO integration tests
│   ├── utils/                # Custom error class and input validators
│   └── server.js             # App entry point
└── frontend/                 # React + TypeScript + Vite client
    ├── .env.example
    ├── vercel.json           # SPA rewrite config for Vercel
    └── src/
        ├── components/       # Sidebar, ChatHeader, MessageBubble, MessageInput, Modals
        ├── pages/            # Login, Register, Dashboard
        ├── services/         # Axios instance & Socket.IO client
        ├── types/            # TypeScript interfaces
        └── utils/            # Formatters & per-tab sessionStorage auth helpers
```

---

## Architecture & Design Decisions

- **Reconnection Without Duplicate Messages**: When a user sends a message, the client generates a UUID `clientMessageId`, adds it to an in-memory outbox, and passes it to Socket.IO. On the backend, both `Message` and `GroupMessage` enforce a partial unique index on `{ sender: 1, clientMessageId: 1 }`. If a client reconnects and retries an unacknowledged message, the server returns the original saved document instead of inserting a duplicate.
- **Live Presence Tracking**: Online status is tracked in an in-memory `Set` of socket IDs per user (`presenceStore.js`) so multi-tab sessions only mark a user offline when their last tab closes, and API queries always reflect live socket state.
- **MongoDB Indexing**: Conversation queries use compound indexes (`{ sender: 1, receiver: 1, createdAt: 1 }`, `{ receiver: 1, sender: 1, createdAt: 1 }`, and `{ group: 1, createdAt: 1 }`), while sidebar previews and unread counts are computed in single aggregation pipelines.
- **Attachments**: Files are uploaded via an authenticated `POST /api/upload` endpoint (validated by MIME type, file extension, and size limit) and stored under `backend/uploads/`, while attachment metadata (`url`, `fileName`, `fileType`, `fileSize`, `isImage`) is embedded directly inside message documents.

---

## Local Setup & Execution

### Prerequisites

- **Node.js** v18 or higher (tested on v22)
- **MongoDB** (MongoDB Atlas URI or a local MongoDB instance)

### 1. Clone the Repository

```bash
git clone https://github.com/sanikommurohitha123-sketch/real-time-chat.git
cd real-time-chat
```

### 2. Configure Environment Variables

Create the environment files from the provided `.env.example` templates (never commit real `.env` files):

```bash
# Backend
cp backend/.env.example backend/.env

# Frontend (optional locally, defaults to http://localhost:5000)
cp frontend/.env.example frontend/.env
```

Update `backend/.env` with your MongoDB connection string and JWT secret:

```env
PORT=5000
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
MONGO_DB_NAME=chatapp
JWT_SECRET=your_long_random_secret_key
JWT_EXPIRES_IN=7d
CLIENT_ORIGIN=http://localhost:5173
MAX_UPLOAD_SIZE_MB=10
```

And in `frontend/.env`:

```env
VITE_API_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000
```

### 3. Install Dependencies

```bash
# Backend dependencies
cd backend
npm install

# Frontend dependencies
cd ../frontend
npm install
```

### 4. Run the Application

Start the backend and frontend in two separate terminals:

**Terminal 1 — Backend (`http://localhost:5000`):**
```bash
cd backend
npm run dev
```

**Terminal 2 — Frontend (`http://localhost:5173`):**
```bash
cd frontend
npm run dev
```

Open **`http://localhost:5173`** in your browser. You can open two tabs in the same browser and sign in with different accounts—each tab maintains its own session via `sessionStorage`.

---

## Running Checks & Tests

### Frontend Typecheck, Lint, and Build

```bash
cd frontend
npm run typecheck
npm run lint
npm run build
```

### Backend Integration Tests

With the backend server running locally (or pointed at `TEST_API_URL`):

```bash
cd backend
npm test
```

This runs `test/integrationTest.js` to verify authentication, JWT protection, file uploads, Socket.IO messaging, reconnection deduplication, typing indicators, delivery/read receipts, group management, and search.

---

## Deployment Guide

### Backend (Render / Railway)

1. Create a new **Web Service** connected to this GitHub repository.
2. Set **Root Directory** to `backend`.
3. Set **Build Command** to `npm install` and **Start Command** to `npm start`.
4. Add environment variables: `MONGO_URI`, `MONGO_DB_NAME`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_ORIGIN` (your deployed frontend URL), and `MAX_UPLOAD_SIZE_MB`.

### Frontend (Vercel / Netlify)

1. Import this GitHub repository and set **Root Directory** to `frontend`.
2. Build Command: `npm run build` | Output Directory: `dist`.
3. Add environment variables:
   - `VITE_API_URL=https://<your-backend-url>/api`
   - `VITE_SOCKET_URL=https://<your-backend-url>`
4. Update `CLIENT_ORIGIN` on the backend to match your deployed frontend URL.
