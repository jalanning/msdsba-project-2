# Final Project

## Required Software

- A MySQL database, we recommend XAMPP for windows or MAMP for macOS with apple silicon
- A system with nodejs installed for running npm install / start scripts

## Database Configuration

In order for the application to connect to the database following variables should be set in a file named `.env` at the root of the `backend` directory.

```
PORT=5050
DB_USER=root
PASSWORD=root
DATABASE=annas_flooring
DB_PORT=3306
HOST=localhost
JWT_SECRET=your_jwt_secret_here
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD_HASH=$2b$10$3ZmrYfVvGRNDDbWCs.RRpOIFgWOFT8A3gM77T0/uRXZ7bDAD5nDyi
```

The admin password is `123` from this hash.

## Install Application Dependencies

Since both the frontend and backend use node, they both have their dependencies installed using `npm`

In two separate terminal windows:

```
cd frontend
npm install
```

```
cd Backend
npm install
```

## Initialize the database

First, run the following to create the database. The same action can also be done through the GUI options on the website, if preferred.
```
CREATE DATABASE annas_flooring;
USE annas_flooring;
```

Copy the entirety of the sql.txt file and run it in the sql workbench portal.

## Start the application

The frontend and backend servers can be started from the same terminal windows as those that were used to install project dependencies.

For the frontend:

```
npm run dev
```

And for the backend:
```
npm run start
```

## Access the website

The frontend should be launched by the node server at localhost:5173, navigate there to use the website.

## Test accounts
For the Anna admin account, the username and hashed password are stored in environment variables

From the example above:
email: admin@example.com
password: 123

There are many test accounts provisioned by the software, but registering a user is also a good way to test using a client account.


