import { ObjectId } from 'mongodb';
import sanitizeHtml from 'sanitize-html';

export class InputError extends Error {
  status = 400;
}

export function checkString(value, field = 'Text', max = 2000) {
  // Form callers pass a length limit, while model validators pass an options object.
  if (typeof max === 'object' && max !== null) return validateString(value, field, max);
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    throw new InputError(`${field} must contain 1 to ${max} characters.`);
  return value.trim();
}

export function checkId(value) {
  if (value instanceof ObjectId) return value;
  const id = checkString(value, 'ID');
  if (!/^[a-f\d]{24}$/i.test(id)) throw new InputError('Invalid ID.');
  return new ObjectId(id);
}

export function checkInteger(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) value = Number(value);
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new InputError(`Expected a whole number between ${min} and ${max}.`);
  return value;
}

export function checkPrice(value, field, options) {
  if (field !== undefined) return validatePrice(value, field, options);
  const raw = typeof value === 'number' ? String(value) : checkString(value, 'Price');
  if (!/^\d+(\.\d{1,2})?$/.test(raw) || Number(raw) > 1e12)
    throw new InputError('Use a nonnegative dollar amount with at most two decimal places.');
  return Number(raw);
}

export function checkDate(value, field = 'Date', options) {
  if (value instanceof Date || value === null) return validateDate(value, field, options);
  const day = checkString(value, 'Date', 10);
  const date = new Date(day + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(+date) ||
      date.toISOString().slice(0, 10) !== day) throw new InputError('Use a valid YYYY-MM-DD date.');
  return date;
}

// Store plain text. Always render with escaped Handlebars expressions or textContent.
export function sanitizeText(value, max = 2000) {
  const clean = sanitizeHtml(checkString(value, 'Text', max), {
    allowedTags: [], allowedAttributes: {}
  });
  return checkString(clean.replaceAll('&amp;', '&'), 'Text', max);
}


// ============================================================
// GENERAL VALIDATION
// ============================================================

const validateString = (str, varName, {
    allowNull = false,
    allowEmpty = false,
    min = 1,
    max = Infinity,
    lowercase = false,
    uppercase = false,
    allowedValues = null,
    regex = null
} = {}) => {
    if (str === null && allowNull)
    {
        return null;
    }
    if (str === null || str === undefined)
    {
        throw400Error(varName + " must be provided");
    }
    if (typeof(str)!=='string')
    {
        throw400Error(varName + " must be a string");
    }
    str = str.trim();
    if (str === '' && allowEmpty)
    {
        return "";
    }
    if (str.length < min || str.length > max)
    {
        throw400Error(varName + " has an invalid length");
    }
    if (lowercase)
    {
        str = str.toLowerCase();
    }
    if (uppercase)
    {
        str = str.toUpperCase();
    }
    if (allowedValues !== null && !(allowedValues.includes(str)))
    {
        throw400Error(varName + " must be one of: " + allowedValues.join(", "));
    }
    if (regex !== null && !(regex.test(str)))
    {
        throw400Error(varName + " has an invalid format");
    }
    return str;
};

export const checkNumber = (num, varName, {
    allowNull = false,
    integer = false,
    allowZero = true,
    allowNegative = false,
    min = -Infinity,
    max = Infinity,
    decimalPlaces = null
} = {}) => {
    if (allowNull && num === null)
    {
        return null;
    }
    if (num === null || num === undefined)
    {
        throw400Error(varName + " must be provided");
    }
    if (!Number.isFinite(num))
    {
        throw400Error(varName + " must be a number");
    }
    if (integer && (num % 1 !== 0))
    {
        throw400Error(varName + " must be an integer");
    }
    if (!allowZero && num === 0)
    {
        throw400Error(varName + " must not be zero");
    }
    if (!allowNegative && num < 0)
    {
        throw400Error(varName + " must not be negative");
    }
    if (num < min || num > max)
    {
        throw400Error(varName + " is out of acceptable range");
    }
    if (decimalPlaces !== null && Number(num.toFixed(decimalPlaces)) !== num)
    {
        throw400Error(varName + " must have at most " + decimalPlaces + " decimal places");
    }
    return num;
};

export const checkBoolean = (bool, varName) => {
    if (bool === null || bool === undefined)
    {
        throw400Error(varName + " must be provided");
    }
    if (typeof(bool)!=='boolean')
    {
        throw400Error(varName + " must be a boolean");
    }
    return bool;
};

export const checkObjectId = (id, varName) => {
    if (id === null || id === undefined)
    {
        throw400Error(varName + " must be provided");
    }
    id = checkString(id, varName, { regex: /^[0-9a-fA-F]{24}$/});
    return new ObjectId(id);
};

const validateDate = (date, varName, {
    allowNull = false,
    allowPast = true,
    allowFuture = true,
    allowToday = true
} = {}) => {
    if (allowNull && date === null)
    {
        return null;
    }
    if (date === null || date === undefined)
    {
        throw400Error(varName + " must be provided");
    }
    if (!(date instanceof Date) || Number.isNaN(date.getTime()))
    {
        throw400Error(varName + " must be a valid Date");
    }
    const now = new Date();
    const startOfToday = new Date(now).setHours(0, 0, 0, 0);
    const startOfTomorrow = new Date(now).setHours(24, 0, 0, 0);
    const timestamp = date.getTime();
    if (!allowPast && timestamp < startOfToday)
    {
        throw400Error(varName + " can not be in the past");
    }
    if (!allowFuture && timestamp >= startOfTomorrow)
    {
        throw400Error(varName + " can not be in the future");
    }
    if (!allowToday && timestamp >= startOfToday && timestamp < startOfTomorrow)
    {
        throw400Error(varName + " can not be today");
    }
    return date;
};

export const checkObject = (obj, varName, {
    allowNull = false,
    allowEmpty = false,
    requiredKeys = [],
    allowedKeys = null
} = {}) => {
    if (allowNull && obj === null)
    {
        return null;
    }
    if (obj === null || obj === undefined)
    {
        throw400Error(varName + " must be provided");
    }
    if (typeof obj !== 'object' || Array.isArray(obj))
    {
        throw400Error(varName + " must be an object");
    }
    if (requiredKeys.some(key => !Object.hasOwn(obj, key)))
    {
        throw400Error(varName + " is missing a required key");
    }
    if (allowedKeys !== null && Object.keys(obj).some(key => !allowedKeys.includes(key)))
    {
        throw400Error(varName + " has an unexpected key");
    }
    if (!allowEmpty && Object.keys(obj).length === 0)
    {
        throw400Error(varName + " must have at least one entry");
    }
    return obj;
};

export const checkArray = (arr, varName, {
    allowNull = false,
    allowEmpty = false,
    allowDuplicates = true,
    min = 0,
    max = Infinity
} = {}) => {
    if (allowNull && arr === null)
    {
        return null;
    }
    if (!Array.isArray(arr))
    {
        throw400Error(varName + " must be an array");
    }
    if (!allowEmpty && arr.length === 0)
    {
        throw400Error(varName + " must not be empty");
    }
    if (!allowDuplicates && new Set(arr).size < arr.length)
    {
        throw400Error(varName + " can not contain duplicates");
    }
    if (arr.length < min || arr.length > max)
    {
        throw400Error(varName + " is out of acceptable size range");
    }
    return arr;
};

export const checkStringArray = (arr, varName, options = {}) => {
    const { arrayOptions = {}, stringOptions = {} } = options;
    arr = checkArray(arr, varName, {...arrayOptions, allowDuplicates: true});
    if (arr === null)
    {
        return null;
    }
    arr = arr.map((str, index) => checkString(str, varName + "[" + index + "]", stringOptions))
    if (arrayOptions.allowDuplicates === false && new Set(arr).size < arr.length)
    {
        throw400Error(varName + " can not contain duplicates");
    }
    return arr;
};

export const checkObjectArray = (arr, varName, options = {}) => {
    const { arrayOptions = {}, objectOptions = {} } = options;
    arr = checkArray(arr, varName, {...arrayOptions});
    if (arr === null)
    {
        return null;
    }
    arr = arr.map((str, index) => checkObject(str, varName + "[" + index + "]", objectOptions))
    return arr;
};

// ============================================================
// USER VALIDATION
// ============================================================

export const checkName = (name, varName) => {
    return checkString(name, varName);
};

export const checkEmail = (email) => {
    email = checkString(email, "email", {lowercase: true, regex: /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/});
    return email;
};

export const checkPassword = (password) => {
    if (password === null || password === undefined)
    {
        throw400Error("Password must be a String with Substance.");
    }
    if (typeof(password)!=='string')
    {
        throw400Error("Password must be a String with Substance.");
    }
    if (password === '')
    {
        throw400Error("Password must be a String with Substance.");
    }
    if (/\s/.test(password))
    {
        throw400Error("Password must not contain spaces.");
    }
    if (password.length < 8)
    {
        throw400Error("Password must have at least 8 characters.");
    }
    if (!/[A-Z]/.test(password))
    {
        throw400Error("Password must contain at least one capitalized letter.");
    }
    if (!/[a-z]/.test(password))
    {
        throw400Error("Password must contain at least one lowercase letter.");
    }
    if (!/[0-9]/.test(password))
    {
        throw400Error("Password must contain at least one number.");
    }
    if (!/[^a-zA-Z0-9]/.test(password))
    {
        throw400Error("Password must contain at least one special character.");
    }
    return password;
};

export const checkRole = (role) => {
    role = checkString(role, "role", {allowedValues: ["customer","owner"]});
    return role;
};


// ============================================================
// ADDRESS VALIDATION
// ============================================================

export const checkState = (state) => {
    return checkString(state, "state", {
        uppercase: true,
        allowedValues: [
            "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DC", "DE", "FL", "GA",
            "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD",
            "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ",
            "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC",
            "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
            "AS", "GU", "MP", "PR", "VI", "AA", "AE", "AP", "FM", "MH", "PW"
        ]
    });
};

export const checkZip = (zip) => {
    return checkString(zip, "zip", {regex: /^\d{5}(?:-\d{4})?$/})
};

export const checkAddress = (address) => {
    address = checkObject(address, "address", {
        requiredKeys: ["_id", "label", "fullName", "street", "city", "state", "zip", "isDefault"],
        allowedKeys: ["_id", "label", "fullName", "street", "city", "state", "zip", "isDefault"]
    });
    return {
        _id: address._id instanceof ObjectId
            ? address._id
            : checkObjectId(address._id, "address _id"),
        label: checkString(address.label, "Address label"),
        fullName: checkName(address.fullName, "Address fullName"),
        street: checkString(address.street, "Address street"),
        city: checkString(address.city, "Address city"),
        state: checkState(address.state),
        zip: checkZip(address.zip),
        isDefault: checkBoolean(address.isDefault, "Address isDefault")
    }
};

export const checkShippingAddress = (shippingAddress) => {
    shippingAddress = checkObject(shippingAddress, "address", {
        requiredKeys: ["fullName", "street", "city", "state", "zip"],
        allowedKeys: ["fullName", "street", "city", "state", "zip"]
    });
    return {
        fullName: checkName(shippingAddress.fullName, "shippingAddress fullName"),
        street: checkString(shippingAddress.street, "shippingAddress street"),
        city: checkString(shippingAddress.city, "shippingAddress city"),
        state: checkState(shippingAddress.state),
        zip: checkZip(shippingAddress.zip)
    }
};

// ============================================================
// PRODUCT VALIDATION
// ============================================================

export const styles = ["Hanging", "Shell", "Pointsettia", "Flower"];

export const checkStyle = (style) => {
    return checkString(style, "style", {allowedValues: styles});
};

export const sizes = ["Small", "Medium", "Large", "Extra Large"];

export const checkSize = (size) => {
    return checkString(size, "size", {allowedValues: sizes});
};

const validatePrice = (price, varName, {
    allowZero = true,
    allowNegative = false
} = {}) => {
    return checkNumber(price, varName, {allowZero, allowNegative, decimalPlaces: 2})
};

export const checkImagePath = (path) => {
    return checkString(path, "path", {regex:  /^\/public\/images\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:svg|png|jpe?g|webp)$/i});
};


// ============================================================
// REVIEW VALIDATION
// ============================================================

export const checkRating = (rating) => {
    return checkNumber(rating, "rating", {integer: true, min: 1, max: 5});
};

export const checkReview = (review) => {
    review = checkObject(review, "review", {
        requiredKeys: ["_id", "userId", "reviewerName", "orderId", "rating", "comment", "photos", "createdAt", "updatedAt"],
        allowedKeys: ["_id", "userId", "reviewerName", "orderId", "rating", "comment", "photos", "createdAt", "updatedAt"]
    });
    return {
        _id: review._id instanceof ObjectId
            ? review._id
            : checkObjectId(review._id, "review _id"),
        userId: review.userId instanceof ObjectId
            ? review.userId
            : checkObjectId(review.userId, "review userId"),
        reviewerName: checkName(review.reviewerName, "review reviewerName"),
        orderId: review.orderId instanceof ObjectId
            ? review.orderId
            : checkObjectId(review.orderId, "review orderId"),
        rating: checkRating(review.rating),
        comment: checkString(review.comment, "review comment"),
        photos: checkStringArray(review.photos, "review photos", {
            arrayOptions: { allowEmpty: true },
            stringOptions: { regex: /^\/public\/uploads\/reviews\/[a-z0-9_-]+\.(?:svg|png|jpe?g|webp)$/i }
        }),
        createdAt: validateDate(review.createdAt, "review createdAt"),
        updatedAt: validateDate(review.updatedAt, "review updatedAt")
    };
};

// ============================================================
// CUSTOMIZATION OPTION VALIDATION
// ============================================================

export const checkOptionType = (type) => {
    const options = ["pattern", "color", "lighting", "addOn"];
    return checkString(type, "type", {allowedValues: options});
};

export const checkAllowedSizes = (allowedSizes) => {
    return checkStringArray(allowedSizes, "allowed Sizes", {
        arrayOptions: { allowDuplicates: false },
        stringOptions: { allowedValues: sizes }
    });
};

export const checkSelectedOption = (option) => {
    option = checkObject(option, "option", {
        requiredKeys: ["optionId", "name", "price"],
        allowedKeys: ["optionId", "name", "price"]
    });
    return {
        optionId: option.optionId instanceof ObjectId
            ? option.optionId
            : checkObjectId(option.optionId, "option id"),
        name: checkName(option.name, "Option name"),
        price: checkPrice(option.price, "option price")
    };
};


// ============================================================
// SHOP SETTINGS VALIDATION
// ============================================================

export const checkPercentage = (percentage, varName) => {
    return checkNumber(percentage, varName, {min: 0, max: 100});
};

export const checkBulkDiscountTier = (tier) => {
    tier = checkObject(tier, "tier", {
        requiredKeys: ["minQuantity", "percentOff"],
        allowedKeys: ["minQuantity", "percentOff"]
    });
    return {
        minQuantity: checkNumber(tier.minQuantity,  "Minimum quantity", {integer: true, min: 1}),
        percentOff: checkPercentage(tier.percentOff, "Percent Off")
    };
};

export const checkBulkDiscountTiers = (tiers) => {
    tiers = checkArray(tiers, "tiers", {allowEmpty: true}).map(tier => checkBulkDiscountTier(tier));
    const temp = tiers.map(tier => tier.minQuantity);
    if (new Set(temp).size < temp.length)
    {
        throw400Error("Bulk discount tiers must have different minimum quantities");
    }
    return tiers;
};

// ============================================================
// ORDER VALIDATION
// ============================================================

export const checkOrderNumber = (orderNumber) => {

};

export const checkOrderStatus = (status) => {
    const orderStatuses = [
        "Pending",
        "Accepted",
        "In Production",
        "Shipped",
        "Completed",
        "Rejected",
        "Cancelled"
    ];
    return checkString(status, "status", {allowedValues: orderStatuses});
};

export const checkQuantity = (quantity) => {
    return checkNumber(quantity, "quantity", {integer: true, min: 1});
};

export const checkCustomization = (customization) => {
    const customizationKeys = ["productName", "style", "size", "lighting", "addOns"];
    customization = checkObject(customization, "customization", {
        requiredKeys: customizationKeys,
        allowedKeys: customizationKeys
    });
    return {
        productName: checkName(customization.productName, "customization productName"),
        style: checkStyle(customization.style),
        size: checkSize(customization.size),
        lighting: checkSelectedOption(customization.lighting),
        addOns: checkAddOns(customization.addOns)
    };
};

export const checkAddOns = (addOns) => {
    return checkArray(addOns, "addOns", {allowEmpty: true, max: 1}).map(option => checkSelectedOption(option));
};

export const checkPriceBreakdown = (priceBreakdown) => {
    const priceBreakdownKeys = [
        "basePrice",
        "optionsTotal",
        "unitPrice",
        "subtotal",
        "bulkDiscount",
        "rushFee",
        "shipping",
        "adjustment",
        "adjustmentNote",
        "total"
    ];
    priceBreakdown = checkObject(priceBreakdown, "customization", {
        requiredKeys: priceBreakdownKeys,
        allowedKeys: priceBreakdownKeys
    });
    return {
        basePrice: checkPrice(priceBreakdown.basePrice, "priceBreakdown base price"),
        optionsTotal: checkPrice(priceBreakdown.optionsTotal, "priceBreakdown options total"),
        unitPrice: checkPrice(priceBreakdown.unitPrice, "priceBreakdown unit price"),
        subtotal: checkPrice(priceBreakdown.subtotal, "priceBreakdown subtotal"),
        bulkDiscount: checkPrice(priceBreakdown.bulkDiscount, "priceBreakdown bulk discount"),
        rushFee: checkPrice(priceBreakdown.rushFee, "priceBreakdown rush fee"),
        shipping: checkPrice(priceBreakdown.shipping, "priceBreakdown shipping"),
        adjustment: checkPrice(priceBreakdown.adjustment, "priceBreakdown adjustment", {allowNegative: true}),
        adjustmentNote: checkString(priceBreakdown.adjustmentNote, "priceBreakdown adjustment note", {allowNull: true}),
        total: checkPrice(priceBreakdown.total, "priceBreakdown total")
    }
};

export const checkStatusHistoryEntry = (entry) => {
    const statusHistoryEntryKeys = [
        "_id",
        "status",
        "changedBy",
        "changedByRole",
        "note",
        "timestamp"
    ];
    entry = checkObject(entry, "Status history entry", {
        requiredKeys: statusHistoryEntryKeys,
        allowedKeys: statusHistoryEntryKeys
    });
    const requiresReason = ["Rejected", "Cancelled"].includes(checkOrderStatus(entry.status));

    return {
        _id: entry._id instanceof ObjectId
            ? entry._id
            : checkObjectId(entry._id, "Status history ID"),
        status: checkOrderStatus(entry.status),
        changedBy: entry.changedBy instanceof ObjectId
            ? entry.changedBy
            : checkObjectId(entry.changedBy, "Changed by"),
        changedByRole: checkRole(entry.changedByRole),
        note: checkString(entry.note, "Status note", {allowNull: !requiresReason}),
        timestamp: validateDate(entry.timestamp, "Status timestamp")
    };
};

export const checkMessage = (message) => {
    const messageKeys = ["_id", "senderId", "senderRole", "text", "sentAt", "isRead"];
    message = checkObject(message, "Message", {
        requiredKeys: messageKeys,
        allowedKeys: messageKeys
    });

    return {
        _id: message._id instanceof ObjectId
            ? message._id
            : checkObjectId(message._id, "Message ID"),
        senderId: message.senderId instanceof ObjectId
            ? message.senderId
            : checkObjectId(message.senderId, "Sender ID"),
        senderRole: checkRole(message.senderRole),
        text: checkString(message.text, "Message text"),
        sentAt: validateDate(message.sentAt, "Sent at"),
        isRead: checkBoolean(message.isRead, "Is read")
    };
};

// ============================================================
// PRICING HELPERS
// ============================================================

export const calculateOptionsTotal = (customization) => {
    let totalCents = Math.round(customization.lighting.price * 100);

    for (const addOn of customization.addOns)
    {
        totalCents += Math.round(addOn.price * 100);
    }

    return totalCents / 100;
};

export const calculateUnitPrice = (basePrice, optionsTotal) => {
    const baseCents = Math.round(basePrice * 100);
    const optionsCents = Math.round(optionsTotal * 100);

    return (baseCents + optionsCents) / 100;
};

export const calculateSubtotal = (unitPrice, quantity) => {
    return (Math.round(unitPrice * 100) * quantity) / 100;
};

export const calculateBulkDiscount = (subtotal, quantity, tiers) => {
    let best = null;
    for (const tier of tiers)
    {
        if (quantity < tier.minQuantity)
        {
            continue;
        }
        if (best === null || tier.minQuantity > best.minQuantity)
        {
            best = tier;
        }
    }
    if (best === null)
    {
        return 0;
    }
    return Math.round((subtotal * (best.percentOff/100))*100)/100;
};

export const calculateRushFee = (subtotal, neededBy, leadTimeDays, rushFeePercent) => {
    if (neededBy === null)
    {
        return 0;
    }
    
    const dateParts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "numeric",
        day: "numeric"
    }).formatToParts(new Date());

    const year = Number(dateParts.find(part => part.type === "year").value);
    const month = Number(dateParts.find(part => part.type === "month").value);
    const day = Number(dateParts.find(part => part.type === "day").value);

    const today = Date.UTC(year, month - 1, day);
    const daysUntil = Math.round((neededBy.getTime() - today) / 86_400_000);

    if (daysUntil >= leadTimeDays)
    {
        return 0;
    }

    return Math.round(Math.round(subtotal * 100) * rushFeePercent / 100) / 100;
};

export const calculateShipping = (shippingPrice, quantity) => {
    return (Math.round(shippingPrice * 100) * quantity) / 100
};

export const calculateTotal = (subtotal, bulkDiscount, rushFee, shipping, adjustment) => {
    return (Math.round(subtotal * 100) - Math.round(bulkDiscount * 100) + Math.round(rushFee * 100) + Math.round(shipping * 100) + Math.round(adjustment * 100)) / 100;
};

export const calculatePriceBreakdown = (product, customization, quantity, neededBy, settings) => {
    const basePrice = product.basePrice;
    const optionsTotal = calculateOptionsTotal(customization);
    const unitPrice = calculateUnitPrice(basePrice, optionsTotal);

    const subtotal = calculateSubtotal(unitPrice, quantity);

    const bulkDiscount = calculateBulkDiscount(subtotal, quantity, settings.bulkDiscountTiers);
    const rushFee = calculateRushFee(subtotal, neededBy, product.leadTimeDays, settings.rushFeePercent);
    const shipping = calculateShipping(product.shippingPrice, quantity);

    const adjustment = 0;
    const adjustmentNote = null;
    const total = calculateTotal(subtotal, bulkDiscount, rushFee, shipping, adjustment);

    return {
        basePrice,
        optionsTotal,
        unitPrice,
        subtotal,
        bulkDiscount,
        rushFee,
        shipping,
        adjustment,
        adjustmentNote,
        total
    };
};


// ============================================================
// MISCELLANEOUS HELPERS
// ============================================================

export const calculateAverageRating = (reviews) => {
    if (reviews.length === 0)
    {
        return 0;
    }
    return reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
};

export const generateOrderNumber = () => {
    
};

export function throw400Error(val)
{
    throw new InputError(val);
}
