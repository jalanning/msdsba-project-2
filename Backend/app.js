// Backend: application services, accessible by URIs


const express = require('express')
const cors = require ('cors')
const dotenv = require('dotenv')
const jwt = require('jsonwebtoken')
dotenv.config()

const app = express();

const dbService = require('./dbService');


app.use(cors());
app.use(express.json())
app.use(express.urlencoded({extended: false}));

function requireAuth(request, response, next) {
    const authHeader = request.headers.authorization;
    const token = authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7)
        : null;

    if (!token) {
        return response.status(401).json({error: 'Authentication required'});
    }
    if (!process.env.JWT_SECRET) {
        return response.status(500).json({error: 'Authentication is not configured'});
    }

    jwt.verify(token, process.env.JWT_SECRET, (error, payload) => {
        if (error) {
            return response.status(401).json({error: 'Invalid or expired token'});
        }

        request.user = payload;
        next();
    });
}


app.post('/api/register/user', (request, response) => {
    console.log("app: register a client.");
    const {username, password, firstname, lastname, credit_card_number, phone_number, address} = request.body;
    const db = dbService.getDbServiceInstance();
    db.registerUser(username, password, firstname, lastname, credit_card_number, phone_number, address)
        .then(data => response.json({data: data}))
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.post('/api/signin', async (request, response) => {
    if (!process.env.JWT_SECRET) {
        return response.status(500).json({success: false, error: 'Authentication is not configured'});
    }
    const {username, password} = request.body;
    
    const db = dbService.getDbServiceInstance();
    db.signInUser(username, password)
        .then(client_id => {
            if (!client_id) {
                return response.status(401).json({success: false});
            }

            const token = jwt.sign({client_id}, process.env.JWT_SECRET, {expiresIn: '1h'});
            response.json({success: true, token});
        })
        .catch(err => {
            console.log(err);
            response.status(500).json({success: false});
        });
});

app.post('/api/request', requireAuth, (request, response) => {
    console.log("app: make a request.");
    const {budget, notes, address, installation_date, rooms = [], photos = []} = request.body;
    const db = dbService.getDbServiceInstance();
    db.makeRequest(request.user.client_id, budget, notes, address, installation_date, rooms, photos)
        .then(data => response.json({data: data}))
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
    
});

app.get('/api/catalog', (request, response) => {
    console.log("app: get catalog.");
    const db = dbService.getDbServiceInstance();
    db.getCatalog()
        .then(data => response.json({data: data}))
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});

        });
});    

app.get('/api/requests', requireAuth, (request, response) => {
    console.log("app: get requests.");
    const db = dbService.getDbServiceInstance();
    db.getRequests()
        .then(data => response.json({data: data}))
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

// if we configure here directly
app.listen(5050, 
    () => {
        console.log("I am listening on the fixed port 5050.")
    }
);
