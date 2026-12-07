const { z } = require('zod');

function blankToUndefined(val) {
  return val === '' || val === null || val === undefined ? undefined : val;
}

function blankToNull(val) {
  return val === '' ? null : val;
}

const optionalNonNegativeNum = z.preprocess(blankToUndefined, z.coerce.number().min(0).optional());
const optionalPositiveNum = z.preprocess(blankToUndefined, z.coerce.number().positive().optional());
const nullablePositiveNum = z.preprocess(blankToNull, z.coerce.number().positive().optional().nullable());
const nullablePositiveInt = z.preprocess(blankToNull, z.coerce.number().int().positive().optional().nullable());
const optionalPositiveInt = z.preprocess(blankToUndefined, z.coerce.number().int().positive().optional());
const optionalNonNegativeInt = z.preprocess(blankToUndefined, z.coerce.number().int().min(0).optional());

module.exports = {
  optionalNonNegativeNum,
  optionalPositiveNum,
  nullablePositiveNum,
  nullablePositiveInt,
  optionalPositiveInt,
  optionalNonNegativeInt,
};
