const { body } = require('express-validator');

function passwordRule(field) {
    return body(field).isString().bail()
        .isLength({ min: 8 }).withMessage('Use at least eight characters.')
        .matches(/[A-Z]/).withMessage('Include a capital letter.')
        .matches(/[0-9]/).withMessage('Include a number.')
        .custom(value => Buffer.byteLength(value, 'utf8') <= 72)
        .withMessage('Passwords must fit within 72 UTF-8 bytes.');
}

// express-validator includes the submitted value by default. Keep passwords,
// verification links and recovery codes out of all validation responses.
const validationMessages = errors => errors.array().map(({ path, msg }) => ({ path, msg }));
module.exports = { passwordRule, validationMessages };
