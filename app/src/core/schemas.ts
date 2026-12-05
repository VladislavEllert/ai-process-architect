// Оригинальные схемы организаторов, без правок. Ajv2020 в строгом режиме;
// strictRequired выключен: схема сценария использует `not: { required: [...] }`
// без описания свойств внутри `not`, это валидно по спецификации.
import Ajv2020 from 'ajv/dist/2020';
import type { ErrorObject } from 'ajv';
import processSchema from '../../../fixtures/Test data/process.schema.json';
import toBeSchema from '../../../fixtures/Test data/to_be.schema.json';

const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false });

export const validateProcessSchema = ajv.compile(processSchema);
export const validateScenarioSchema = ajv.compile(toBeSchema);

export type SchemaError = ErrorObject;
