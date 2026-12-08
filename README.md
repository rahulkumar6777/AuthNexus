# OAuth Platform

I'm building a self-hosted authentication platform that I can use across my own applications and eventually make available to other developers as well.

The idea is to have a single authentication server instead of building a separate login system for every application. Developers will be able to register their applications, manage OAuth credentials, configure redirect URLs and integrate the authentication service into their projects.

This project is currently in early development.

## Tech Stack

- Node.js and Express.js — backend and REST APIs
- MongoDB and Mongoose — database
- oidc-provider — OAuth 2.0 and OpenID Connect
- Argon2id — password hashing
- Zod — input and environment validation
- React and Vite — planned frontend
- Docker — local development and deployment

## Project Structure

```text
oauth-platform/
└── backend/
    ├── src/
    │   ├── config/
    │   ├── modules/
    │   │   ├── auth/
    │   │   ├── users/
    │   │   ├── developers/
    │   │   ├── organizations/
    │   │   ├── applications/
    │   │   └── oauth/
    │   ├── middleware/
    │   ├── adapters/
    │   ├── routes/
    │   ├── utils/
    │   ├── app.js
    │   └── server.js
    ├── .env.example
    └── package.json
```

## Getting Started

Make sure you have a supported Node.js LTS release, npm and MongoDB installed. You can also run MongoDB using Docker.

### 1. Install dependencies

From the project root:

```bash
cd backend
npm install
```

### 2. Configure environment variables

Create a `.env` file inside the `backend` directory and add the following:

```env
NODE_ENV=development
PORT=4000
HOST=127.0.0.1
MONGODB_URI=mongodb://127.0.0.1:27017/oauth_platform
ISSUER_URL=http://localhost:4000
FRONTEND_URL=http://localhost:5173
```

If you're using MongoDB Atlas, replace `MONGODB_URI` with your own connection string. Never commit your `.env` file or real credentials.

### 3. Start MongoDB

If you don't already have a MongoDB instance running, you can use Docker:

```bash
docker run -d --name oauth-mongodb -p 127.0.0.1:27017:27017 -v oauth_mongo_data:/data/db mongo:8.0
```

This command is intended for local development only.

### 4. Start the backend

```bash
npm run dev
```

The server should be available at `http://localhost:4000`.

### 5. Check the server

Open the following URL in your browser or Postman:

```http
GET http://localhost:4000/api/v1/health
```

The endpoint should return the server status and MongoDB connection status once the backend foundation is set up.

## Planned Features

- Centralized user registration and login
- Single Sign-On (SSO) across applications
- OAuth 2.0 and OpenID Connect support
- Developer accounts, organizations and projects
- Application registration and OAuth client credentials
- Redirect URI and scope management
- Access, refresh and ID tokens
- Session management and token revocation
- Developer dashboard and integration documentation
- Email verification, password reset and multi-factor authentication

## Development Roadmap

- [ ] Express server and MongoDB setup (in progress)
- [ ] User registration and login
- [ ] Session management
- [ ] Email verification and password reset
- [ ] Developer accounts and organizations
- [ ] Application registration and client management
- [ ] OAuth and OIDC integration
- [ ] MongoDB persistence for OIDC data
- [ ] Developer dashboard and consent pages
- [ ] Security testing and production deployment

## Security

Since this project deals with authentication, security is an important part of the development process. The plan is to use an established OAuth/OIDC library rather than implement the protocol from scratch.

Passwords will be hashed using Argon2id. OAuth clients will use appropriate authorization flows, including Authorization Code with PKCE for user-facing applications. Redirect URIs will be strictly validated, and client secrets will only be issued to confidential clients. HTTPS, secure cookies, rate limiting and signing key management will be required for production.

The project is not production-ready yet. The features and security measures listed above are development goals, not claims of completed implementation.

## References

- [OAuth 2.0](https://oauth.net/2/)
- [OpenID Connect](https://openid.net/developers/how-connect-works/)
- [oidc-provider](https://github.com/panva/node-oidc-provider)
- [OAuth 2.0 Security Best Practices](https://www.rfc-editor.org/rfc/rfc9700.html)

## Author

Rahul Kumar
