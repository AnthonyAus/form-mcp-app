/**
 * Conditions over inert data, and the check arriving answers get before they are recorded.
 *
 * The operator table is the one the contract names — a fixed lookup, never `eval`. The same
 * logic is re-implemented in the view (it has no imports); the two must agree, and the drift
 * check in the guidance test is what keeps names honest on the server side.
 */

import { ContractError } from "./contract.mjs";

/** Read a field's value from an answers object by dot path. Row fields read the first row. */
export function readPath(answers, path) {
  let current = answers;
  for (const segment of path.split(".")) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) current = current[0];
    if (typeof current !== "object") return undefined;
    current = current[segment];
  }
  return current;
}

function isEmpty(value) {
  return value === undefined || value === null || value === "" ||
    (Array.isArray(value) && value.length === 0);
}

/** One clause over the fixed operator table. */
export function applyClause(value, clause) {
  const { op } = clause;
  const target = clause.value;
  switch (op) {
    case "equals": return value === target;
    case "notEquals": return value !== target;
    case "in": return Array.isArray(target) && target.includes(value);
    case "notIn": return Array.isArray(target) && !target.includes(value);
    case "contains":
      if (Array.isArray(value)) return value.includes(target);
      return typeof value === "string" && typeof target === "string" && value.includes(target);
    case "notContains":
      if (Array.isArray(value)) return !value.includes(target);
      return !(typeof value === "string" && typeof target === "string" && value.includes(target));
    case "gt": return typeof value === "number" && value > target;
    case "gte": return typeof value === "number" && value >= target;
    case "lt": return typeof value === "number" && value < target;
    case "lte": return typeof value === "number" && value <= target;
    case "isEmpty": return isEmpty(value);
    case "isFilled": return !isEmpty(value);
    default: return false;
  }
}

/** Evaluate an inert expression `{ all | any | not: [clauses] }` over the answers. */
export function evaluateExpression(expr, answers) {
  if (expr === null || typeof expr !== "object" || Array.isArray(expr)) return false;
  const parts = [];
  if (Array.isArray(expr.all)) {
    parts.push(expr.all.every((clause) => applyClause(readPath(answers, clause.field), clause)));
  }
  if (Array.isArray(expr.any)) {
    parts.push(expr.any.some((clause) => applyClause(readPath(answers, clause.field), clause)));
  }
  if (expr.not !== undefined) {
    const clauses = Array.isArray(expr.not) ? expr.not : [expr.not];
    parts.push(!clauses.every((clause) => applyClause(readPath(answers, clause.field), clause)));
  }
  if (parts.length === 0) return false;
  return parts.every(Boolean);
}

/** The paths a condition hides, given the answers so far. */
export function hiddenPaths(contract, answers) {
  const hidden = new Set();
  for (const condition of contract.conditions) {
    if (condition.visibleIf && !evaluateExpression(condition.visibleIf, answers)) {
      hidden.add(condition.target);
    }
  }
  return hidden;
}

/** Drop the fields a condition hid from the answers about to be recorded. */
export function dropHidden(contract, answers) {
  const hidden = hiddenPaths(contract, answers);
  if (hidden.size === 0) return answers;
  const out = structuredClone(answers);
  for (const path of hidden) {
    const segments = path.split(".");
    let current = out;
    for (const segment of segments.slice(0, -1)) {
      if (current === undefined || current === null) break;
      if (Array.isArray(current)) current = current[0];
      current = current[segment];
    }
    if (current === undefined || current === null || typeof current !== "object") continue;
    const last = segments[segments.length - 1];
    if (Array.isArray(current)) {
      for (const row of current) if (row && typeof row === "object") delete row[last];
    } else {
      delete current[last];
    }
  }
  return out;
}

function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value; // "string" | "number" | "boolean" | "object" | ...
}

function matchesType(value, declared) {
  const actual = typeOf(value);
  switch (declared) {
    case "string": return actual === "string";
    case "number": return actual === "number";
    case "integer": return actual === "number" && Number.isInteger(value);
    case "boolean": return actual === "boolean";
    case "object": return actual === "object";
    case "array": return actual === "array";
    case "null": return actual === "null";
    default: return true;
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Check one value against one property schema. Returns a list of `{ field, message }` faults,
 * empty when the value satisfies the contract. `skip` names fields a condition hid: they are
 * neither asked for nor checked.
 */
export function checkValue(value, prop, field, skip) {
  const faults = [];
  if (skip.has(field)) return faults;
  if (value === undefined) return faults; // requiredness is checked by the caller
  if (prop.type && !matchesType(value, prop.type)) {
    faults.push({ field, message: `${field}: expected ${prop.type}, got ${typeOf(value)}` });
    return faults;
  }
  if (Array.isArray(prop.enum) && !prop.enum.some((v) => v === value)) {
    faults.push({ field, message: `${field}: ${JSON.stringify(value)} is not one of ${prop.enum.map((v) => JSON.stringify(v)).join(", ")}` });
  }
  if (prop.format === "email" && typeof value === "string" && !EMAIL.test(value)) {
    faults.push({ field, message: `${field}: "${value}" is not an email address` });
  }
  if (typeof value === "number") {
    if (typeof prop.minimum === "number" && value < prop.minimum) {
      faults.push({ field, message: `${field}: ${value} is below the minimum ${prop.minimum}` });
    }
    if (typeof prop.maximum === "number" && value > prop.maximum) {
      faults.push({ field, message: `${field}: ${value} is above the maximum ${prop.maximum}` });
    }
  }
  if (typeof value === "string" && typeof prop.minLength === "number" && value.length < prop.minLength) {
    faults.push({ field, message: `${field}: shorter than the minimum length ${prop.minLength}` });
  }
  if (prop.type === "object" && prop.properties) {
    faults.push(...checkObject(value, prop, field, skip));
  }
  if (prop.type === "array" && prop.items && typeOf(value) === "array") {
    value.forEach((row, i) => {
      const rowField = `${field}[${i}]`;
      if (prop.items.type === "object" && prop.items.properties) {
        faults.push(...checkObject(row, prop.items, rowField, skip));
      } else if (prop.items.type && !matchesType(row, prop.items.type)) {
        faults.push({ field: rowField, message: `${rowField}: expected ${prop.items.type}, got ${typeOf(row)}` });
      }
    });
  }
  return faults;
}

function checkObject(value, schema, field, skip) {
  const faults = [];
  if (typeOf(value) !== "object") return faults;
  for (const [name, prop] of Object.entries(schema.properties ?? {})) {
    const path = field ? `${field}.${name}` : name;
    faults.push(...checkValue(value[name], prop, path, skip));
  }
  return faults;
}

/**
 * Check the whole answers object against the contract: declared required values present
 * (hidden ones excepted), types, enums and the format hints the contract carries.
 * Returns `{ ok: true }` or `{ ok: false, faults }` with the failing field named in each.
 */
export function validateAnswers(contract, answers) {
  if (answers === null || typeof answers !== "object" || Array.isArray(answers)) {
    return { ok: false, faults: [{ field: "(answers)", message: "the answers must be a JSON object" }] };
  }
  const skip = hiddenPaths(contract, answers);
  const schema = contract.requestedSchema;
  const faults = [];
  for (const name of schema.required ?? []) {
    if (skip.has(name)) continue;
    const value = answers[name];
    if (value === undefined || value === null || value === "") {
      faults.push({ field: name, message: `${name}: the contract requires a value` });
    }
  }
  for (const [name, prop] of Object.entries(schema.properties ?? {})) {
    faults.push(...checkValue(answers[name], prop, name, skip));
  }
  return faults.length === 0 ? { ok: true } : { ok: false, faults };
}

export { ContractError };
