BREW & BLISS — COFFEE SHOP FRONTEND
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
