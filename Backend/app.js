// Backend: application services, accessible by URIs


const express = require('express')
const cors = require ('cors')
const dotenv = require('dotenv')
const jwt = require('jsonwebtoken')
const bcrypt = require('bcrypt')
dotenv.config()

const app = express();

const dbService = require('./dbService');
const {decodePhotoDataUrl, MAX_REQUEST_PHOTOS} = require('./photoUtils');
const REMOVAL_RATE_PER_SQUARE_FOOT = 15;
const MATERIAL_WASTE_PERCENTAGE = 10;
const MAX_QUOTE_AMOUNT = 99999999.99;
const MAX_BILL_AMOUNT = 99999999.99;
const ORDER_STATUSES = new Set(['scheduled', 'completed', 'cancelled']);


app.use(cors());
app.use(express.json({limit: '36mb'}))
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

function requireAdmin(request, response, next) {
    if (!request.user || request.user.role !== 'admin') {
        return response.status(403).json({error: 'Administrator access required'});
    }
    next();
}

function requireClient(request, response, next) {
    const clientId = request.user && request.user.client_id;
    if (!Number.isSafeInteger(clientId) || clientId < 1) {
        return response.status(403).json({error: 'Client access required'});
    }
    next();
}

function isValidDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const parsedDate = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
}


app.post('/api/register/user', (request, response) => {
    console.log("app: register a client.");
    const {username, password, firstname, lastname, credit_card_number, phone_number, address} = request.body;
    const db = dbService.getDbServiceInstance();
    db.registerUser(username, password, firstname, lastname, credit_card_number, phone_number, address)
        .then(data => response.json({data: {id: data.id}}))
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

app.post('/api/admin/signin', async (request, response) => {
    const {JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD_HASH} = process.env;
    if (!JWT_SECRET || !ADMIN_EMAIL || !ADMIN_PASSWORD_HASH) {
        return response.status(500).json({success: false, error: 'Admin authentication is not configured'});
    }

    const body = request.body || {};
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !password) {
        return response.status(401).json({success: false, error: 'Email or password is incorrect'});
    }

    try {
        const passwordMatches = await bcrypt.compare(password, ADMIN_PASSWORD_HASH);
        if (email !== ADMIN_EMAIL.trim().toLowerCase() || !passwordMatches) {
            return response.status(401).json({success: false, error: 'Email or password is incorrect'});
        }

        const token = jwt.sign({role: 'admin', sub: 'anna'}, JWT_SECRET, {expiresIn: '1h'});
        response.json({success: true, token});
    } catch (error) {
        console.log(error);
        response.status(500).json({success: false, error: 'Unable to authenticate admin'});
    }
});

app.post('/api/verify-login', requireAuth, (request, response) => {
    return response.json({success: true});
});
app.post('/api/verify-admin-login', requireAuth, requireAdmin, (request, response) => {
    return response.json({success: true});
});

app.post('/api/request', requireAuth, (request, response) => {
    console.log("app: make a request.");
    const {budget, notes, address, installation_date, rooms = [], photos: photoData = []} = request.body;
    if (!Array.isArray(photoData)) {
        return response.status(400).json({error: 'Photos must be provided as a list of images'});
    }
    if (photoData.length > MAX_REQUEST_PHOTOS) {
        return response.status(400).json({error: `A request can include at most ${MAX_REQUEST_PHOTOS} photos`});
    }

    const parsedPhotos = photoData.map(decodePhotoDataUrl);
    const invalidPhoto = parsedPhotos.find(photo => photo.error);
    if (invalidPhoto) {
        return response.status(400).json({error: invalidPhoto.error});
    }
    const photos = parsedPhotos.map(photo => photo.photo);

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

app.get('/api/requests', requireAuth, requireAdmin, (request, response) => {
    console.log("app: get requests.");
    const db = dbService.getDbServiceInstance();
    db.getRequests()
        .then(data => response.json({data: data}))
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.get('/api/requests/:requestId', requireAuth, requireAdmin, (request, response) => {
    const requestId = Number(request.params.requestId);
    if (!Number.isSafeInteger(requestId) || requestId < 1) {
        return response.status(400).json({error: 'Invalid request ID'});
    }

    const db = dbService.getDbServiceInstance();
    db.getRequestDetails(requestId)
        .then(data => {
            if (!data) {
                return response.status(404).json({error: 'Request not found'});
            }
            response.json({data: data});
        })
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.get('/api/orders', requireAuth, requireAdmin, (request, response) => {
    const db = dbService.getDbServiceInstance();
    db.getOrders()
        .then(data => response.json({data}))
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.get('/api/bills', requireAuth, requireAdmin, (request, response) => {
    const db = dbService.getDbServiceInstance();
    db.getBills()
        .then(data => response.json({data}))
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.post('/api/orders/:orderId/bills', requireAuth, requireAdmin, (request, response) => {
    const orderId = Number(request.params.orderId);
    if (!Number.isSafeInteger(orderId) || orderId < 1) {
        return response.status(400).json({error: 'Invalid order ID'});
    }

    const db = dbService.getDbServiceInstance();
    db.createBill(orderId)
        .then(data => {
            if (!data) {
                return response.status(404).json({error: 'Accepted order not found'});
            }
            if (data.conflict === 'order_not_completed') {
                return response.status(409).json({error: 'A bill can only be issued after the order is completed'});
            }
            if (data.conflict === 'bill_already_exists') {
                return response.status(409).json({error: 'This order already has a bill'});
            }
            response.status(201).json({data});
        })
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.post('/api/bills/:billId/respond', requireAuth, requireAdmin, (request, response) => {
    const billId = Number(request.params.billId);
    if (!Number.isSafeInteger(billId) || billId < 1) {
        return response.status(400).json({error: 'Invalid bill ID'});
    }

    const body = request.body || {};
    const responseType = body.response_type;
    if (!['explanation', 'charge', 'discount', 'credit'].includes(responseType)) {
        return response.status(400).json({error: 'Response must be an explanation, charge, discount, or credit'});
    }
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (!note || note.length > 2000) {
        return response.status(400).json({error: 'A response note of 1 to 2000 characters is required'});
    }

    let adjustment = null;
    if (responseType !== 'explanation') {
        const description = typeof body.description === 'string' ? body.description.trim() : '';
        const amount = body.amount;
        if (!description || description.length > 255) {
            return response.status(400).json({error: 'An adjustment description of 1 to 255 characters is required'});
        }
        if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > MAX_BILL_AMOUNT
            || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) {
            return response.status(400).json({error: 'Adjustment amount must be positive and no more than 99,999,999.99'});
        }
        if (responseType === 'charge' && body.client_approved !== true) {
            return response.status(400).json({error: 'Confirm that the client approved this additional charge'});
        }
        adjustment = {
            description,
            amount,
            client_approved: responseType === 'charge' && body.client_approved === true
        };
    }

    const db = dbService.getDbServiceInstance();
    db.respondToBill(billId, responseType, note, adjustment)
        .then(data => {
            if (!data) {
                return response.status(404).json({error: 'Bill not found'});
            }
            if (data.conflict === 'bill_not_editable') {
                return response.status(409).json({error: 'Paid or superseded bills cannot be changed'});
            }
            if (data.conflict === 'invalid_adjustment_total') {
                return response.status(400).json({error: 'Adjustment would make the bill total invalid'});
            }
            response.json({data});
        })
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.patch('/api/orders/:orderId/status', requireAuth, requireAdmin, (request, response) => {
    const orderId = Number(request.params.orderId);
    if (!Number.isSafeInteger(orderId) || orderId < 1) {
        return response.status(400).json({error: 'Invalid order ID'});
    }

    const status = request.body && request.body.status;
    if (typeof status !== 'string' || !ORDER_STATUSES.has(status)) {
        return response.status(400).json({error: 'Order status must be scheduled, completed, or cancelled'});
    }

    const db = dbService.getDbServiceInstance();
    db.updateOrderStatus(orderId, status)
        .then(data => {
            if (!data) {
                return response.status(404).json({error: 'Order not found'});
            }
            if (data.conflict === 'invalid_transition') {
                return response.status(409).json({error: `Order cannot move from ${data.current_status} to ${status}`});
            }
            response.json({data});
        })
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.get('/api/client/requests', requireAuth, requireClient, (request, response) => {
    const db = dbService.getDbServiceInstance();
    db.getClientRequests(request.user.client_id)
        .then(data => response.json({data: data}))
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.get('/api/client/orders', requireAuth, requireClient, (request, response) => {
    const db = dbService.getDbServiceInstance();
    db.getOrders(request.user.client_id)
        .then(data => response.json({data}))
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.get('/api/client/bills', requireAuth, requireClient, (request, response) => {
    const db = dbService.getDbServiceInstance();
    db.getBills(request.user.client_id)
        .then(data => response.json({data}))
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.post('/api/client/bills/:billId/disputes', requireAuth, requireClient, (request, response) => {
    const billId = Number(request.params.billId);
    if (!Number.isSafeInteger(billId) || billId < 1) {
        return response.status(400).json({error: 'Invalid bill ID'});
    }
    const note = request.body && typeof request.body.note === 'string' ? request.body.note.trim() : '';
    if (!note || note.length > 2000) {
        return response.status(400).json({error: 'A dispute note of 1 to 2000 characters is required'});
    }

    const db = dbService.getDbServiceInstance();
    db.disputeBill(billId, request.user.client_id, note)
        .then(data => {
            if (!data) {
                return response.status(404).json({error: 'Bill not found'});
            }
            if (data.conflict === 'bill_not_disputable') {
                return response.status(409).json({error: 'Only an issued bill can be disputed'});
            }
            response.status(201).json({data});
        })
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.post('/api/client/bills/:billId/pay', requireAuth, requireClient, (request, response) => {
    const billId = Number(request.params.billId);
    if (!Number.isSafeInteger(billId) || billId < 1) {
        return response.status(400).json({error: 'Invalid bill ID'});
    }

    const db = dbService.getDbServiceInstance();
    db.payBill(billId, request.user.client_id)
        .then(data => {
            if (!data) {
                return response.status(404).json({error: 'Bill not found'});
            }
            if (data.conflict === 'bill_not_payable') {
                return response.status(409).json({error: 'Only an issued bill can be paid'});
            }
            if (data.conflict === 'saved_card_missing') {
                return response.status(409).json({error: 'No saved card is available for this account'});
            }
            response.json({data});
        })
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.get('/api/client/requests/:requestId', requireAuth, requireClient, (request, response) => {
    const requestId = Number(request.params.requestId);
    if (!Number.isSafeInteger(requestId) || requestId < 1) {
        return response.status(400).json({error: 'Invalid request ID'});
    }

    const db = dbService.getDbServiceInstance();
    db.getRequestDetails(requestId, request.user.client_id)
        .then(data => {
            if (!data) {
                return response.status(404).json({error: 'Request not found'});
            }
            response.json({data: data});
        })
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.post('/api/client/requests/:requestId/quotes/:quoteId/respond', requireAuth, requireClient, (request, response) => {
    const requestId = Number(request.params.requestId);
    const quoteId = Number(request.params.quoteId);
    if (!Number.isSafeInteger(requestId) || requestId < 1 || !Number.isSafeInteger(quoteId) || quoteId < 1) {
        return response.status(400).json({error: 'Invalid request or quote ID'});
    }

    const body = request.body || {};
    const allowedResponses = ['accepted', 'countered', 'declined'];
    if (!allowedResponses.includes(body.response)) {
        return response.status(400).json({error: 'Response must be accepted, countered, or declined'});
    }

    if (body.note !== undefined && body.note !== null && typeof body.note !== 'string') {
        return response.status(400).json({error: 'Counter-proposal note must be text'});
    }
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (note.length > 2000) {
        return response.status(400).json({error: 'Counter-proposal notes cannot exceed 2000 characters'});
    }

    const costValues = ['material_cost', 'labor_cost', 'misc_cost'].map(key => body[key] === undefined ? null : body[key]);
    const [materialCost, laborCost, additionalCharges] = costValues;
    if (
        [materialCost, laborCost].some(cost => cost !== null && (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0 || cost > MAX_QUOTE_AMOUNT))
        || (additionalCharges !== null && (
            typeof additionalCharges !== 'number'
            || !Number.isFinite(additionalCharges)
            || Math.abs(additionalCharges) > MAX_QUOTE_AMOUNT
            || Math.abs(additionalCharges * 100 - Math.round(additionalCharges * 100)) > 1e-6
        ))
    ) {
        return response.status(400).json({error: 'Material and labor costs must be non-negative; the add-on total must be between -99,999,999.99 and 99,999,999.99'});
    }
    const quantityValues = ['material_quantity_sqft', 'removal_quantity_sqft'].map(key => body[key] === undefined ? null : body[key]);
    if (quantityValues.some(quantity => quantity !== null && (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity < 0 || quantity > MAX_QUOTE_AMOUNT))) {
        return response.status(400).json({error: 'Counter-proposal quantities must be between 0 and 99,999,999.99 sq. ft.'});
    }
    if (quantityValues[0] !== null && quantityValues[0] <= 0) {
        return response.status(400).json({error: 'Proposed material quantity must be greater than 0 sq. ft.'});
    }
    if (quantityValues[1] !== null && quantityValues[1] * REMOVAL_RATE_PER_SQUARE_FOOT > MAX_QUOTE_AMOUNT) {
        return response.status(400).json({error: 'Proposed removal quantity exceeds the supported charge'});
    }
    if (body.installation_date !== undefined && body.installation_date !== null && !isValidDate(body.installation_date)) {
        return response.status(400).json({error: 'Counter-proposal installation date must be a valid YYYY-MM-DD date'});
    }
    if (body.response === 'countered' && !note && costValues.every(cost => cost === null) && quantityValues.every(quantity => quantity === null) && !body.installation_date) {
        return response.status(400).json({error: 'Provide a note, proposed cost or quantity, or installation date'});
    }

    const db = dbService.getDbServiceInstance();
    db.respondToQuote(requestId, request.user.client_id, quoteId, body.response, {
        note: note || null,
        material_cost: costValues[0],
        material_quantity_sqft: quantityValues[0],
        removal_quantity_sqft: quantityValues[1],
        installation_date: body.installation_date || null,
        labor_cost: costValues[1],
        misc_cost: costValues[2]
    })
        .then(data => {
            if (!data) {
                return response.status(404).json({error: 'Request not found'});
            }
            if (data.conflict === 'stale_quote') {
                return response.status(409).json({error: 'This is not the current quote'});
            }
            if (data.conflict === 'already_responded') {
                return response.status(409).json({error: 'You have already responded to this quote'});
            }
            response.status(201).json({data: data});
        })
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.post('/api/requests/:requestId/quote', requireAuth, requireAdmin, (request, response) => {
    const requestId = Number(request.params.requestId);
    if (!Number.isSafeInteger(requestId) || requestId < 1) {
        return response.status(400).json({error: 'Invalid request ID'});
    }

    const body = request.body || {};
    const expectedVersion = body.expected_version;
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
        return response.status(400).json({error: 'A valid expected quote version is required'});
    }

    const maxCost = MAX_QUOTE_AMOUNT;
    const costs = [body.material_cost, body.labor_cost];
    if (costs.some(cost => typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0 || cost > maxCost)) {
        return response.status(400).json({error: 'Material and labor costs must be between 0 and 99,999,999.99'});
    }
    if (
        typeof body.misc_cost !== 'number'
        || !Number.isFinite(body.misc_cost)
        || Math.abs(body.misc_cost) > maxCost
        || Math.abs(body.misc_cost * 100 - Math.round(body.misc_cost * 100)) > 1e-6
    ) {
        return response.status(400).json({error: 'The miscellaneous/add-on amount must be between -99,999,999.99 and 99,999,999.99'});
    }
    if (body.line_items !== undefined && !Array.isArray(body.line_items)) {
        return response.status(400).json({error: 'Quote line items must be a list'});
    }
    const lineItems = body.line_items || [];
    const allowedLineItemLabels = new Set(['Underlayment', 'Trim/baseboards', 'Stairs', 'Delivery', 'Other', 'Discount']);
    if (lineItems.length > allowedLineItemLabels.size) {
        return response.status(400).json({error: 'Too many quote line items'});
    }
    const seenLineItemLabels = new Set();
    for (const item of lineItems) {
        if (!item || typeof item.note !== 'string' || !allowedLineItemLabels.has(item.note) || seenLineItemLabels.has(item.note)) {
            return response.status(400).json({error: 'Quote line item labels must be unique supported categories'});
        }
        if (typeof item.price !== 'number' || !Number.isFinite(item.price) || Math.abs(item.price) > maxCost || Math.abs(item.price * 100 - Math.round(item.price * 100)) > 1e-6) {
            return response.status(400).json({error: 'Quote line item amounts must be valid amounts with no more than two decimal places'});
        }
        if ((item.note === 'Discount' && item.price >= 0) || (item.note !== 'Discount' && item.price <= 0)) {
            return response.status(400).json({error: 'Charges must be positive and discounts must be negative'});
        }
        seenLineItemLabels.add(item.note);
    }
    if (body.line_items !== undefined && body.misc_cost !== 0) {
        return response.status(400).json({error: 'Use itemized quote lines instead of the legacy miscellaneous amount'});
    }
    const materialQuantity = body.material_quantity_sqft;
    const removalQuantity = body.removal_quantity_sqft;
    if (typeof materialQuantity !== 'number' || !Number.isFinite(materialQuantity) || materialQuantity <= 0 || materialQuantity > maxCost) {
        return response.status(400).json({error: 'Material quantity must be greater than 0 and no more than 99,999,999.99 sq. ft.'});
    }
    if (typeof removalQuantity !== 'number' || !Number.isFinite(removalQuantity) || removalQuantity < 0 || removalQuantity > maxCost || removalQuantity * REMOVAL_RATE_PER_SQUARE_FOOT > maxCost) {
        return response.status(400).json({error: 'Removal quantity is outside the supported range'});
    }
    if (!isValidDate(body.installation_date)) {
        return response.status(400).json({error: 'A valid quote installation date is required'});
    }
    const total = body.material_cost * (1 + MATERIAL_WASTE_PERCENTAGE / 100) + removalQuantity * REMOVAL_RATE_PER_SQUARE_FOOT
        + body.labor_cost + body.misc_cost + lineItems.reduce((sum, item) => sum + item.price, 0);
    if (!Number.isFinite(total) || total < 0 || total > maxCost) {
        return response.status(400).json({error: 'The quote total must be between 0 and 99,999,999.99'});
    }

    const db = dbService.getDbServiceInstance();
    db.createQuote(requestId, body.material_cost, materialQuantity, removalQuantity, body.labor_cost, body.misc_cost, body.installation_date, expectedVersion, lineItems)
        .then(data => {
            if (!data) {
                return response.status(404).json({error: 'Request not found'});
            }
            if (data.conflict === 'already_rejected') {
                return response.status(409).json({error: 'A rejected request cannot be quoted'});
            }
            if (data.conflict === 'already_quoted') {
                return response.status(409).json({error: 'This request already has a quote'});
            }
            if (data.conflict === 'stale_version') {
                return response.status(409).json({error: 'The request quote changed. Reload and try again.'});
            }
            if (data.conflict === 'not_awaiting_anna') {
                return response.status(409).json({error: 'The client must counter the current quote before a revision can be sent'});
            }
            if (data.conflict === 'counter_already_answered' || data.conflict === 'invalid_quote_state') {
                return response.status(409).json({error: 'The request is not ready for a quote'});
            }
            response.status(201).json({data: data});
        })
        .catch(err => {
            console.log(err);
            response.status(500).json({error: 'Internal server error'});
        });
});

app.post('/api/requests/:requestId/reject', requireAuth, requireAdmin, (request, response) => {
    const requestId = Number(request.params.requestId);
    if (!Number.isSafeInteger(requestId) || requestId < 1) {
        return response.status(400).json({error: 'Invalid request ID'});
    }

    const body = request.body || {};
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!reason || reason.length > 200) {
        return response.status(400).json({error: 'A rejection reason of 1 to 200 characters is required'});
    }

    const db = dbService.getDbServiceInstance();
    db.rejectRequest(requestId, reason)
        .then(data => {
            if (!data) {
                return response.status(404).json({error: 'Request not found'});
            }
            if (data.conflict === 'already_rejected') {
                return response.status(409).json({error: 'This request has already been rejected'});
            }
            if (data.conflict === 'quote_already_created') {
                return response.status(409).json({error: 'A request with an existing quote cannot be rejected'});
            }
            response.status(201).json({data: data});
        })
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
