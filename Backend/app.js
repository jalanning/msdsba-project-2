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
const MAX_QUOTE_AMOUNT = 99999999.99;
const MAX_BILL_AMOUNT = 99999999.99;
const ORDER_STATUSES = new Set(['scheduled', 'in_progress', 'completed', 'cancelled']);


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

function areCatalogDimensionsValid(width, length) {
    if (width === null && length === null) {
        return true;
    }
    return typeof width === 'number'
        && Number.isFinite(width)
        && width > 0
        && typeof length === 'number'
        && Number.isFinite(length)
        && length > 0;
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

app.get('/api/admin/catalog', requireAuth, requireAdmin, async (request, response) => {
   const db = dbService.getDbServiceInstance();
   try {
       const [products, options] = await Promise.all([
           db.getCatalog(true),
           db.getCatalogOptions()
       ]);
       response.json({data: {products, options}});
   } catch (error) {
       console.log(error);
       response.status(500).json({error: 'Unable to load catalog'});
   }
});

app.post('/api/admin/manufacturers', requireAuth, requireAdmin, async (request, response) => {
   const name = typeof (request.body || {}).name === 'string' ? request.body.name.trim() : '';
   if (!name || name.length > 50) {
       return response.status(400).json({error: 'Manufacturer name is required and must be at most 50 characters'});
   }

   const db = dbService.getDbServiceInstance();
   try {
       const result = await db.createManufacturer(name);
       response.status(201).json({data: {id: result.insertId}});
   } catch (error) {
       console.log(error);
       response.status(500).json({error: 'Unable to add manufacturer'});
   }
});

app.patch('/api/admin/manufacturers/:manufacturerId', requireAuth, requireAdmin, async (request, response) => {
   const manufacturerId = Number(request.params.manufacturerId);
   if (!Number.isSafeInteger(manufacturerId) || manufacturerId < 1) {
       return response.status(400).json({error: 'Invalid manufacturer ID'});
   }

   const name = typeof (request.body || {}).name === 'string' ? request.body.name.trim() : '';
   if (!name || name.length > 50) {
       return response.status(400).json({error: 'Manufacturer name is required and must be at most 50 characters'});
   }

   const db = dbService.getDbServiceInstance();
   try {
       const found = await db.updateManufacturer(manufacturerId, name);
       if (!found) {
           return response.status(404).json({error: 'Manufacturer not found'});
       }
       response.json({data: {id: manufacturerId}});
   } catch (error) {
       console.log(error);
       response.status(500).json({error: 'Unable to update manufacturer'});
   }
});

app.delete('/api/admin/manufacturers/:manufacturerId', requireAuth, requireAdmin, async (request, response) => {
   const manufacturerId = Number(request.params.manufacturerId);
   if (!Number.isSafeInteger(manufacturerId) || manufacturerId < 1) {
       return response.status(400).json({error: 'Invalid manufacturer ID'});
   }

   const db = dbService.getDbServiceInstance();
   try {
       const result = await db.deleteManufacturer(manufacturerId);
       if (result.notFound) {
           return response.status(404).json({error: 'Manufacturer not found'});
       }
       if (result.inUse) {
           return response.status(409).json({error: 'Manufacturer is assigned to catalog items and cannot be deleted'});
       }
       response.json({data: {id: manufacturerId}});
   } catch (error) {
       console.log(error);
       response.status(500).json({error: 'Unable to delete manufacturer'});
   }
});

app.post('/api/admin/catalog', requireAuth, requireAdmin, async (request, response) => {
   const body = request.body || {};
   const productName = typeof body.product_name === 'string' ? body.product_name.trim() : '';
   const description = body.description;
   const color = typeof body.color === 'string' ? body.color.trim() : body.color === null ? null : undefined;
   const productWidth = body.product_width_dimension_inches;
   const productLength = body.product_length_dimension_inches;
   const unitPrice = body.unit_price;
   const squareFootagePerUnit = body.square_footage_per_unit;
   const floorTypeId = body.floor_type_id;
   const manufacturerId = body.manufacturer_id;
   const pricingUnitId = body.pricing_unit_id;

   if (!productName || productName.length > 50 || typeof description !== 'string' || description.trim().length > 200) {
       return response.status(400).json({error: 'Product name is required and must be at most 50 characters; description must be at most 200 characters'});
   }
   if (color === undefined || (color !== null && color.length > 50)) {
       return response.status(400).json({error: 'Color must be text of at most 50 characters'});
   }
   if (!areCatalogDimensionsValid(productWidth, productLength)) {
       return response.status(400).json({error: 'Enter both positive product dimensions in inches, or leave both blank'});
   }
   if (typeof unitPrice !== 'number' || !Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > 99999999.99) {
       return response.status(400).json({error: 'Unit price must be a positive number'});
   }
   if (
       typeof squareFootagePerUnit !== 'number'
       || !Number.isFinite(squareFootagePerUnit)
       || squareFootagePerUnit <= 0
   ) {
       return response.status(400).json({error: 'Square footage per unit must be a positive number'});
   }
   if (![floorTypeId, manufacturerId, pricingUnitId].every(value => Number.isSafeInteger(value) && value > 0)) {
       return response.status(400).json({error: 'A valid flooring type, manufacturer, and pricing unit are required'});
   }

   const db = dbService.getDbServiceInstance();
   try {
       const result = await db.createCatalogProduct({
           product_name: productName,
           description: description.trim() || null,
           color,
           product_width_dimension_inches: productWidth,
           product_length_dimension_inches: productLength,
           unit_price: unitPrice,
           square_footage_per_unit: squareFootagePerUnit,
           floor_type_id: floorTypeId,
           manufacturer_id: manufacturerId,
           pricing_unit_id: pricingUnitId
       });
       response.status(201).json({data: {id: result.insertId}});
   } catch (error) {
       console.log(error);
       response.status(500).json({error: 'Unable to add catalog item'});
   }
});

app.patch('/api/admin/catalog/:productId', requireAuth, requireAdmin, async (request, response) => {
   const productId = Number(request.params.productId);
   if (!Number.isSafeInteger(productId) || productId < 1) {
       return response.status(400).json({error: 'Invalid catalog product ID'});
   }

   const body = request.body || {};
   const productName = typeof body.product_name === 'string' ? body.product_name.trim() : '';
   const description = body.description;
   const color = typeof body.color === 'string' ? body.color.trim() : body.color === null ? null : undefined;
   const productWidth = body.product_width_dimension_inches;
   const productLength = body.product_length_dimension_inches;
   const unitPrice = body.unit_price;
   const squareFootagePerUnit = body.square_footage_per_unit;
   if (!productName || productName.length > 50 || typeof description !== 'string' || description.trim().length > 200) {
       return response.status(400).json({error: 'Product name is required and must be at most 50 characters; description must be at most 200 characters'});
   }
   if (color === undefined || (color !== null && color.length > 50)) {
       return response.status(400).json({error: 'Color must be text of at most 50 characters'});
   }
   if (!areCatalogDimensionsValid(productWidth, productLength)) {
       return response.status(400).json({error: 'Enter both positive product dimensions in inches, or leave both blank'});
   }
   if (typeof unitPrice !== 'number' || !Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > 99999999.99) {
       return response.status(400).json({error: 'Unit price must be a positive number'});
   }
   if (
       typeof squareFootagePerUnit !== 'number'
       || !Number.isFinite(squareFootagePerUnit)
       || squareFootagePerUnit <= 0
   ) {
       return response.status(400).json({error: 'Square footage per unit must be a positive number'});
   }

   const db = dbService.getDbServiceInstance();
   try {
       const found = await db.updateCatalogProduct(productId, {
           product_name: productName,
           description: description.trim() || null,
           color,
           product_width_dimension_inches: productWidth,
           product_length_dimension_inches: productLength,
           unit_price: unitPrice,
           square_footage_per_unit: squareFootagePerUnit
       });
       if (!found) {
           return response.status(404).json({error: 'Catalog product not found'});
       }
       response.json({data: {id: productId}});
   } catch (error) {
       console.log(error);
       response.status(500).json({error: 'Unable to update catalog item'});
   }
});

app.patch('/api/admin/catalog/:productId/active', requireAuth, requireAdmin, async (request, response) => {
   const productId = Number(request.params.productId);
   if (!Number.isSafeInteger(productId) || productId < 1) {
       return response.status(400).json({error: 'Invalid catalog product ID'});
   }
   const body = request.body || {};
   if (typeof body.is_active !== 'boolean') {
       return response.status(400).json({error: 'Product status must be enabled or disabled'});
   }

   const db = dbService.getDbServiceInstance();
   try {
       const found = await db.setCatalogProductActive(productId, body.is_active);
       if (!found) {
           return response.status(404).json({error: 'Catalog product not found'});
       }
       response.json({data: {id: productId, is_active: body.is_active}});
   } catch (error) {
       console.log(error);
       response.status(500).json({error: 'Unable to update catalog item status'});
   }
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

app.get('/api/admin/dashboard/:report', requireAuth, requireAdmin, async (request, response) => {
    const db = dbService.getDbServiceInstance();
    const reportQueries = {
        'best-customers': () => db.getDashboardBestCustomers(),
        'window-shoppers': () => db.getDashboardWindowShoppers(),
        'monthly-sales': () => {
            const year = request.query.year;
            const month = request.query.month;
            if (
                typeof year !== 'string'
                || !/^\d{4}$/.test(year)
                || Number(year) < 1000
                || Number(year) > 9998
                || typeof month !== 'string'
                || !/^(0?[1-9]|1[0-2])$/.test(month)
            ) {
                return null;
            }
            return db.getDashboardMonthlySales(Number(year), Number(month));
        },
        'inactive-clients': () => db.getDashboardInactiveClients(),
        'largest-projects': () => db.getDashboardLargestProjects(),
        'popular-materials': () => db.getDashboardPopularMaterials(),
        'material-cost-analysis': () => db.getDashboardMaterialCostAnalysis(),
        'overdue-bills': () => db.getDashboardOverdueBills(),
        'problem-customers': () => db.getDashboardProblemCustomers(),
        'excellent-customers': () => db.getDashboardExcellentCustomers(),
    };
    const runReport = reportQueries[request.params.report];
    if (!runReport) {
        return response.status(404).json({error: 'Dashboard report not found'});
    }

    try {
        const data = await runReport();
        if (data === null) {
            return response.status(400).json({error: 'A valid month and year are required'});
        }
        response.json({data});
    } catch (error) {
        console.log(error);
        response.status(500).json({error: 'Unable to load dashboard report'});
    }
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

app.get('/api/bills/:billId', requireAuth, requireAdmin, (request, response) => {
    const billId = Number(request.params.billId);
    if (!Number.isSafeInteger(billId) || billId < 1) {
        return response.status(400).json({error: 'Invalid bill ID'});
    }

    const db = dbService.getDbServiceInstance();
    db.getBill(billId)
        .then(data => {
            if (!data) {
                return response.status(404).json({error: 'Bill not found'});
            }
            response.json({data});
        })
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

    const body = request.body || {};
    let adjustment = null;
    if (body.adjustment !== undefined && body.adjustment !== null) {
        const candidate = body.adjustment;
        if (!['charge', 'discount', 'credit'].includes(candidate.adjustment_type)) {
            return response.status(400).json({error: 'Initial adjustment type must be a charge, discount, or credit'});
        }
        const description = typeof candidate.description === 'string' ? candidate.description.trim() : '';
        const amount = candidate.amount;
        if (!description || description.length > 255) {
            return response.status(400).json({error: 'An initial adjustment description of 1 to 255 characters is required'});
        }
        if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > MAX_BILL_AMOUNT
            || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) {
            return response.status(400).json({error: 'Initial adjustment amount must be positive and no more than 99,999,999.99'});
        }
        if (candidate.adjustment_type === 'charge' && candidate.client_approved !== true) {
            return response.status(400).json({error: 'Confirm that the client approved this additional charge'});
        }
        adjustment = {
            adjustment_type: candidate.adjustment_type,
            description,
            amount,
            client_approved: candidate.adjustment_type === 'charge'
        };
    }

    const db = dbService.getDbServiceInstance();
    db.createBill(orderId, adjustment)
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
            if (data.conflict === 'invalid_adjustment_total') {
                return response.status(400).json({error: 'Initial adjustment would make the bill total invalid'});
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

    const body = request.body || {};
    const status = body.status;
    if (typeof status !== 'string' || !ORDER_STATUSES.has(status)) {
        return response.status(400).json({error: 'Order status must be scheduled, in_progress, completed, or cancelled'});
    }

    let installationDetails = null;
    const hasInstallationDetails = [
        'actual_install_date',
        'completion_date',
        'completion_notes',
        'material_usage',
    ].some(key => Object.prototype.hasOwnProperty.call(body, key));
    if (hasInstallationDetails) {
        const isOptionalDate = value => value === null || isValidDate(value);
        if (
            !isOptionalDate(body.actual_install_date)
            || !isOptionalDate(body.completion_date)
            || typeof body.completion_notes !== 'string'
            || body.completion_notes.length > 2000
            || !Array.isArray(body.material_usage)
        ) {
            return response.status(400).json({error: 'Installation dates, notes, or material quantities are invalid'});
        }

        const materialLineItemIds = new Set();
        for (const item of body.material_usage) {
            if (
                !item
                || !Number.isSafeInteger(item.line_item_id)
                || item.line_item_id < 1
                || materialLineItemIds.has(item.line_item_id)
                || typeof item.actual_installed_sqft !== 'number'
                || !Number.isFinite(item.actual_installed_sqft)
                || item.actual_installed_sqft < 0
                || item.actual_installed_sqft > MAX_QUOTE_AMOUNT
                || Number(item.actual_installed_sqft.toFixed(2)) !== item.actual_installed_sqft
                || typeof item.actual_material_sqft !== 'number'
                || !Number.isFinite(item.actual_material_sqft)
                || item.actual_material_sqft < 0
                || item.actual_material_sqft > MAX_QUOTE_AMOUNT
                || Number(item.actual_material_sqft.toFixed(2)) !== item.actual_material_sqft
            ) {
                return response.status(400).json({error: 'Enter valid installed and consumed square footage for each material'});
            }
            materialLineItemIds.add(item.line_item_id);
        }

        installationDetails = {
            actual_install_date: body.actual_install_date,
            completion_date: body.completion_date,
            completion_notes: body.completion_notes.trim() || null,
            material_usage: body.material_usage,
        };
    }

    const db = dbService.getDbServiceInstance();
    db.updateOrderStatus(orderId, status, installationDetails)
        .then(data => {
            if (!data) {
                return response.status(404).json({error: 'Order not found'});
            }
            if (data.conflict === 'invalid_transition') {
                return response.status(409).json({error: `Order cannot move from ${data.current_status} to ${status}`});
            }
            if (data.conflict === 'invalid_material_usage') {
                return response.status(400).json({error: 'Installed and consumed square footage must be supplied for every quoted material'});
            }
            if (data.conflict === 'missing_material_usage') {
                return response.status(409).json({error: 'Record actual quantities for every material before completing this order'});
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

app.get('/api/client/bills/:billId', requireAuth, requireClient, (request, response) => {
    const billId = Number(request.params.billId);
    if (!Number.isSafeInteger(billId) || billId < 1) {
        return response.status(400).json({error: 'Invalid bill ID'});
    }

    const db = dbService.getDbServiceInstance();
    db.getBill(billId, request.user.client_id)
        .then(data => {
            if (!data) {
                return response.status(404).json({error: 'Bill not found'});
            }
            response.json({data});
        })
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
                return response.status(409).json({error: 'Paid and superseded bills cannot be paid again'});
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

    const suggestedPrice = body.suggested_price === undefined || body.suggested_price === null
        ? null
        : body.suggested_price;
    if (
        suggestedPrice !== null
        && (
            typeof suggestedPrice !== 'number'
            || !Number.isFinite(suggestedPrice)
            || suggestedPrice < 0
            || suggestedPrice > MAX_QUOTE_AMOUNT
            || Math.abs(suggestedPrice * 100 - Math.round(suggestedPrice * 100)) > 1e-6
        )
    ) {
        return response.status(400).json({error: 'Suggested price must be between 0 and 99,999,999.99'});
    }
    if (body.response === 'countered' && !note && suggestedPrice === null) {
        return response.status(400).json({error: 'Provide a note or suggested price'});
    }

    const db = dbService.getDbServiceInstance();
    db.respondToQuote(requestId, request.user.client_id, quoteId, body.response, {
        note: note || null,
        suggested_price: suggestedPrice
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

app.post('/api/requests/:requestId/quote', requireAuth, requireAdmin, async (request, response) => {
    const requestId = Number(request.params.requestId);
    if (!Number.isSafeInteger(requestId) || requestId < 1) {
        return response.status(400).json({error: 'Invalid request ID'});
    }

    const body = request.body || {};
    const expectedVersion = body.expected_version;
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
        return response.status(400).json({error: 'A valid expected quote version is required'});
    }

    if (!Array.isArray(body.line_items) || body.line_items.length === 0) {
        return response.status(400).json({error: 'Quote line items must be a list'});
    }
    const lineItems = body.line_items;
    const allowedCategories = new Set(['material', 'labor', 'other', 'discount']);
    const allowedUnits = new Set(['sq ft', 'flat', 'each', 'hour']);
    if (lineItems.length > 100) {
        return response.status(400).json({error: 'A quote can contain at most 100 line items'});
    }
    const db = dbService.getDbServiceInstance();
    let roomProducts;
    let pricingUnits;
    try {
        [roomProducts, pricingUnits] = await Promise.all([
            db.getRequestRoomProducts(requestId),
            db.getPricingUnitTypes()
        ]);
    } catch (error) {
        console.log(error);
        return response.status(500).json({error: 'Unable to load quote validation data'});
    }
    for (const {unit_type: unitType} of pricingUnits) {
        if (typeof unitType === 'string' && unitType.trim()) {
            allowedUnits.add(unitType);
        }
    }
    const productsByRoomId = new Map(roomProducts.map(room => [Number(room.room_id), room]));

    for (const item of lineItems) {
        if (!item || !allowedCategories.has(item.category)) {
            return response.status(400).json({error: 'Quote line item categories must be material, labor, other, or discount'});
        }
        if (typeof item.description !== 'string' || !item.description.trim() || item.description.trim().length > 200) {
            return response.status(400).json({error: 'Quote line item descriptions must contain 1 to 200 characters'});
        }
        if (item.room_id !== null && (!Number.isSafeInteger(item.room_id) || item.room_id < 1)) {
            return response.status(400).json({error: 'Quote line item room IDs must be valid'});
        }
        if (item.base_sqft !== null && (typeof item.base_sqft !== 'number' || !Number.isFinite(item.base_sqft) || item.base_sqft <= 0 || item.base_sqft > MAX_QUOTE_AMOUNT)) {
            return response.status(400).json({error: 'Quote line item base square footage is outside the supported range'});
        }
        if (
            typeof item.waste_pct !== 'number'
            || !Number.isFinite(item.waste_pct)
            || item.waste_pct < 0
            || item.waste_pct > 100
            || Math.abs(item.waste_pct * 100 - Math.round(item.waste_pct * 100)) > 1e-6
        ) {
            return response.status(400).json({error: 'Quote line item waste percentage must be between 0 and 100'});
        }
        if (
            typeof item.quantity !== 'number'
            || !Number.isFinite(item.quantity)
            || item.quantity <= 0
            || item.quantity > MAX_QUOTE_AMOUNT
            || Math.abs(item.quantity * 100 - Math.round(item.quantity * 100)) > 1e-6
        ) {
            return response.status(400).json({error: 'Quote line item quantity is outside the supported range'});
        }
        if (!allowedUnits.has(item.unit)) {
            return response.status(400).json({error: 'Quote line item unit is not supported'});
        }
        if (
            typeof item.unit_price !== 'number'
            || !Number.isFinite(item.unit_price)
            || Math.abs(item.unit_price) > MAX_QUOTE_AMOUNT
            || Math.abs(item.unit_price * 100 - Math.round(item.unit_price * 100)) > 1e-6
        ) {
            return response.status(400).json({error: 'Quote line item unit price is outside the supported range'});
        }
        if (
            typeof item.line_total !== 'number'
            || !Number.isFinite(item.line_total)
            || Math.abs(item.line_total) > MAX_QUOTE_AMOUNT
            || Math.abs(item.line_total * 100 - Math.round(item.line_total * 100)) > 1e-6
        ) {
            return response.status(400).json({error: 'Quote line item total is outside the supported range'});
        }
        if ((item.category === 'discount' && (item.unit_price >= 0 || item.line_total >= 0))
            || (item.category !== 'discount' && (item.unit_price <= 0 || item.line_total <= 0))) {
            return response.status(400).json({error: 'Charges must be positive and discounts must be negative'});
        }
        let expectedQuantity = item.quantity;
        const roomProduct = item.room_id === null ? null : productsByRoomId.get(item.room_id);
        if (item.category === 'material' && (!roomProduct || roomProduct.product_id === null)) {
            return response.status(400).json({error: 'Material line items must be assigned to a room with a catalog product'});
        }
        if (item.category === 'material' && roomProduct && roomProduct.product_id !== null) {
            if (item.base_sqft === null) {
                return response.status(400).json({error: 'Catalog material lines must include base square footage'});
            }
            const productUnit = roomProduct.unit_type === 'Square Foot' ? 'sq ft' : roomProduct.unit_type;
            const coveragePerUnit = Number(roomProduct.square_footage_per_unit);
            if (!productUnit || item.unit !== productUnit || !Number.isFinite(coveragePerUnit) || coveragePerUnit <= 0) {
                return response.status(400).json({error: 'Material line unit or product coverage does not match the selected catalog item'});
            }
            const requiredSquareFeet = item.base_sqft * (1 + item.waste_pct / 100);
            expectedQuantity = productUnit === 'sq ft'
                ? Number(requiredSquareFeet.toFixed(2))
                : Math.ceil(requiredSquareFeet / coveragePerUnit - 1e-10);
        } else if (item.base_sqft !== null) {
            expectedQuantity = item.base_sqft * (item.category === 'labor' ? 1 : 1 + item.waste_pct / 100);
        }
        if (Math.abs(expectedQuantity - item.quantity) > 0.02) {
            return response.status(400).json({error: 'Line item quantity does not match its square-footage coverage and waste percentage'});
        }
        const expectedTotal = item.quantity * item.unit_price;
        if (Math.abs(expectedTotal - item.line_total) > 0.02) {
            return response.status(400).json({error: 'Line item total does not match quantity and unit price'});
        }
    }
    if (!isValidDate(body.installation_date)) {
        return response.status(400).json({error: 'A valid quote installation date is required'});
    }
    const totals = {
        estimated_material_cost: lineItems
            .filter(item => item.category === 'material')
            .reduce((sum, item) => sum + item.line_total, 0),
        estimated_labor_cost: lineItems
            .filter(item => item.category === 'labor')
            .reduce((sum, item) => sum + item.line_total, 0),
        total_extra_costs: lineItems
            .filter(item => item.category === 'other')
            .reduce((sum, item) => sum + item.line_total, 0),
        total_discounts: lineItems
            .filter(item => item.category === 'discount')
            .reduce((sum, item) => sum + item.line_total, 0)
    };
    totals.final_estimated_total = totals.estimated_material_cost
        + totals.estimated_labor_cost
        + totals.total_extra_costs
        + totals.total_discounts;
    for (const [key, value] of Object.entries(totals)) {
        if (!Number.isFinite(value) || value < (key === 'total_discounts' ? -MAX_QUOTE_AMOUNT : 0) || value > MAX_QUOTE_AMOUNT) {
            return response.status(400).json({error: 'Quote totals are outside the supported range'});
        }
    }
    if (totals.final_estimated_total < 0 || totals.final_estimated_total > MAX_QUOTE_AMOUNT) {
        return response.status(400).json({error: 'The quote total must be between 0 and 99,999,999.99'});
    }

    db.createQuote(requestId, body.installation_date, expectedVersion, totals, lineItems)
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
            if (data.conflict === 'invalid_line_item_room') {
                return response.status(400).json({error: 'A line item references a room outside this request'});
            }
            if (data.conflict === 'invalid_line_item_catalog') {
                return response.status(400).json({error: 'Material line items must be assigned to a room with a catalog product'});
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
