FOUR BEANS CAFE — COFFEE SHOP FRONTEND
=====================================

HOW TO OPEN IN VISUAL STUDIO CODE
1. Extract the ZIP file.
2. Open the extracted folder in Visual Studio Code.
3. Install the "Live Server" extension if it is not already installed.
4. Right-click index.html and select "Open with Live Server".
5. Use the navigation links to open the other pages.

PAGES INCLUDED
- index.html       Home page
- menu.html        Product menu, category filters, search, add-to-cart, wishlist
- customize.html   Build Your Own Coffee with live price calculation
- cart.html        Cart quantity controls, remove item, BREW10 coupon, demo checkout
- wishlist.html    Saved favourite products
- login.html       Demo sign-in form
- tracking.html    Latest demo order status
- admin.html       Admin dashboard UI preview
- about.html       About/story page
- contact.html     Contact form

IMAGE / BACKGROUND
Put your preferred coffee background photo inside the assets folder and name it:
coffee-background.jpg
The CSS already uses this exact path in the hero, story and custom sections.
When you send your own photo, replace this file with your photo (keep the same name).

IMPORTANT PROJECT NOTE
This is the FRONTEND demonstration using HTML, CSS and JavaScript. Cart, wishlist and demo
orders use the browser's localStorage, so they work in the same browser on the same device.
Login, contact submission, payment, inventory, real order tracking, recommendations, loyalty
points and admin data are not connected to a server yet.

Your proposal specifies PHP + MySQL for the backend. Those parts need PHP APIs and a MySQL
database to become a real full-stack system. Never use real customer passwords or payment
details in this frontend demo.


WHAT'S NEW IN THIS VERSION
- One shared, upgraded footer on every page (newsletter box, link columns, contact, back-to-top).
- Scroll animations, page-hero animations, hover effects and toast notifications (no more alert() popups).
- Customize page rebuilt: clickable option cards, live glass-mug preview, animated price, Surprise me / Reset.
- Menu page: smooth filtering, drink counter, empty state, zoom-on-hover images, Customize call-to-action.
- Cart / wishlist show product photos; styles added for components that had none (forms, tracking steps, admin table).
- Animations respect the visitor's 'reduce motion' setting.
- about.html content and design are unchanged (only the shared footer was swapped in).

ROUND 2 CHANGES
- Menu: each drink has a quantity picker (1, 2 or a custom number from 1 to 99). Drink photos restored.
- Sign in / Sign up: real validation (valid email format, password rules, matching passwords, duplicate-email check).
  Demo accounts are stored in this browser (passwords are hashed). Real accounts need the PHP + MySQL backend.
- 'Sign in' is in the header on every page; it becomes 'Hi, Name' after signing in.
- 'Track order' appears in the header once an order has been placed. The tracking page shows items, total and a demo status timeline.
- Our Story page extended with stats, values, how-it-works steps, a quote band and a call to action.
