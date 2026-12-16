# OHO COFFE CO. — Final Project

A café ordering and management web application with a browser-based frontend, Node.js/Express API, and MariaDB/MySQL database.

## Project structure

```text
four-beans-final-project/
├── index.html
├── src/
│   ├── assets/
│   │   ├── fonts/
│   │   └── images/
│   ├── css/
│   │   ├── styles.css
│   │   ├── admin.css
│   │   └── animations.css
│   └── js/
│       ├── app.js
│       ├── admin.js
│       ├── data.js
│       ├── validation.js
│       └── animations.js
├── server/
│   ├── db.js
│   ├── index.js
│   ├── seed.js
│   ├── schema.sql
│   └── middleware/
│       └── auth.js
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
├── TEAM_DIVISION.md
└── GITHUB_UPLOAD_GUIDE.md
```

## Main features

- Home, About, Menu, Customize, Offers and Reviews views
- Cart drawer, checkout and order tracking
- Customer login/registration and student email OTP verification
- Wishlist filtering from the Menu view
- Admin dashboard for orders, products, inventory/materials and contact messages
- Express API and MariaDB/MySQL persistence

## Requirements

- Node.js (preferably 20 or newer)
- MariaDB or MySQL server
- npm

## Run locally

1. Create/open the database server.
2. Run `server/schema.sql` in MariaDB/MySQL. It creates the `oho_coffee_co` database and its tables.
3. In the project folder, install dependencies:

   ```bash
   npm install
   ```

4. Set the environment variables shown in `.env.example` in your terminal/hosting environment:
   `PORT`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `JWT_SECRET`.

   The current code reads environment variables from `process.env`; it does not automatically load a `.env` file. With Node.js 20.6+, you can copy `.env.example` to `.env` and run:

   ```bash
   node --env-file=.env server/index.js
   ```

   Or set the variables in your system/hosting dashboard and run `npm start`.

5. Start the application:

   ```bash
   npm start
   ```

6. Open `http://localhost:3000` (or the port you configured).

## Important notes

- Do not upload `.env`, passwords, API keys, database credentials, or real customer data to GitHub.
- `node_modules/`, AI Studio temporary artifacts, logs, and generated build output are intentionally excluded. Every team member can recreate dependencies with `npm install`.
- `index.html` is the single entry page. The individual views are sections inside it, not separate standalone HTML pages.
- `src/js/app.js` coordinates shared state, navigation, cart, wishlist, checkout, authentication and API calls. Coordinate edits to it to avoid overwriting another teammate's work.
- See [TEAM_DIVISION.md](TEAM_DIVISION.md) for the page ownership map and shared-file rules.
- See [GITHUB_UPLOAD_GUIDE.md](GITHUB_UPLOAD_GUIDE.md) before updating the existing team repository.
