/**
 * The contract, read as data.
 *
 * A contract is the one the `form-dynamic-artifact` skill writes: `requestedSchema` (a JSON
 * Schema object describing the answers), optional `sections` (layout) and optional `conditions`
 * (inert logic). Unknown members are ignored, never fatal, so a contract written for a richer
 * renderer still works here. What cannot be drawn is refused before anything is shown, and every
 * refusal names the member at fault.
 *
 * Nothing in a contract is executed. Conditions are inert objects over a fixed operator table —
 * a string that looks like code is an invalid condition, not something to evaluate.
 */

/** The operators a condition clause may use. A clause is `{ field, op, value? }`. */
export const CONDITION_OPS = Object.freeze([
  "equals", "notEquals", "in", "notIn", "contains", "notContains",
  "gt", "gte", "lt", "lte", "isEmpty", "isFilled",
]);

const OPS = new Set(CONDITION_OPS);
const LOGICAL = new Set(["all", "any", "not"]);

export class ContractError extends Error {
  constructor(message) {
    super(message);
    this.name = "ContractError";
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Every field path the schema declares, as dot paths. A path walks `properties` at each level;
 * an array property whose items are objects continues the path into the row (`tags.label`).
 * An array whose items are not objects is refused here: repeatable groups collect rows of
 * questions, not lists of primitives.
 */
export function fieldPaths(schema, prefix = "") {
  const paths = [];
  const walk = (node, at) => {
    if (!isPlainObject(node?.properties)) return;
    for (const [name, prop] of Object.entries(node.properties)) {
      const path = at ? `${at}.${name}` : name;
      paths.push(path);
      if (!isPlainObject(prop)) continue;
      if (prop.type === "object" || (prop.properties && !prop.type)) {
        walk(prop, path);
      } else if (prop.type === "array") {
        const rowSchema = isPlainObject(prop.items) &&
          (prop.items.type === "object" || isPlainObject(prop.items.properties));
        if (!rowSchema) {
          throw new ContractError(
            `requestedSchema.${at ? at + "." : ""}${name} is an array whose items are not an object: ` +
            "repeatable groups collect rows of questions, so an array property's items must be an object",
          );
        }
        walk(prop.items, path);
      }
    }
  };
  walk(schema, prefix);
  return paths;
}

/** Check one inert condition expression: `{ all | any | not: [ { field, op, value? } ] }`. */
function checkExpression(expr, where, knownPaths) {
  if (!isPlainObject(expr)) {
    throw new ContractError(
      `${where} is not an inert condition object: expected { "all" | "any" | "not": [ { "field", "op", "value" } ] }, ` +
      `got ${JSON.stringify(expr)}`,
    );
  }
  const keys = Object.keys(expr).filter((k) => LOGICAL.has(k));
  if (keys.length === 0) {
    throw new ContractError(
      `${where} is not an inert condition object: no "all", "any" or "not" member found`,
    );
  }
  for (const key of keys) {
    const clauses = expr[key];
    const list = key === "not" && isPlainObject(clauses) ? [clauses] : clauses;
    if (!Array.isArray(list)) {
      throw new ContractError(`${where}.${key} must be a list of condition clauses`);
    }
    for (const [i, clause] of list.entries()) {
      checkClause(clause, `${where}.${key}[${i}]`, knownPaths);
    }
  }
}

function checkClause(clause, where, knownPaths) {
  if (!isPlainObject(clause)) {
    throw new ContractError(`${where} is not a condition clause object: ${JSON.stringify(clause)}`);
  }
  if (typeof clause.field !== "string" || clause.field.length === 0) {
    throw new ContractError(`${where}.field must be a field path string`);
  }
  if (!knownPaths.includes(clause.field)) {
    throw new ContractError(`${where}.field names "${clause.field}", which is not a field the schema declares`);
  }
  if (typeof clause.op !== "string" || !OPS.has(clause.op)) {
    throw new ContractError(
      `${where}.op must be one of ${CONDITION_OPS.map((o) => `"${o}"`).join(", ")}, got ${JSON.stringify(clause.op)}`,
    );
  }
  // `value` is data; it is carried untouched and never interpreted.
}

/**
 * Parse and check a contract. Returns a normalized copy; throws ContractError naming the fault.
 * Unknown top-level and section members are ignored.
 */
export function parseContract(input) {
  if (!isPlainObject(input)) {
    throw new ContractError(`the contract must be a JSON object, got ${JSON.stringify(input)}`);
  }
  const schema = input.requestedSchema;
  if (!isPlainObject(schema)) {
    throw new ContractError(`requestedSchema is not an object: ${JSON.stringify(schema)}`);
  }
  if (!isPlainObject(schema.properties) || Object.keys(schema.properties).length === 0) {
    throw new ContractError("requestedSchema declares no properties: there is no question to draw");
  }

  const paths = fieldPaths(schema);
  const known = new Set(paths);

  const sections = [];
  if (input.sections !== undefined) {
    if (!Array.isArray(input.sections)) {
      throw new ContractError(`sections must be a list of sections, got ${JSON.stringify(input.sections)}`);
    }
    for (const [i, section] of input.sections.entries()) {
      if (!isPlainObject(section)) {
        throw new ContractError(`sections[${i}] is not an object: ${JSON.stringify(section)}`);
      }
      if (section.fields !== undefined) {
        if (!Array.isArray(section.fields) || section.fields.some((f) => typeof f !== "string")) {
          throw new ContractError(`sections[${i}].fields must be a list of field paths`);
        }
        for (const field of section.fields) {
          if (!known.has(field)) {
            throw new ContractError(`sections[${i}].fields names "${field}", which is not a field the schema declares`);
          }
        }
      }
      // Unknown section attributes are ignored, not fatal.
      sections.push({
        id: typeof section.id === "string" ? section.id : undefined,
        title: typeof section.title === "string" ? section.title : undefined,
        fields: section.fields ? [...section.fields] : undefined,
        layout: isPlainObject(section.layout) ? { ...section.layout } : undefined,
      });
    }
  }

  const conditions = [];
  if (input.conditions !== undefined) {
    if (!Array.isArray(input.conditions)) {
      throw new ContractError(`conditions must be a list of conditions, got ${JSON.stringify(input.conditions)}`);
    }
    for (const [i, condition] of input.conditions.entries()) {
      if (!isPlainObject(condition)) {
        throw new ContractError(`conditions[${i}] is not an object: ${JSON.stringify(condition)}`);
      }
      if (typeof condition.target !== "string" || !known.has(condition.target)) {
        throw new ContractError(
          `conditions[${i}].target names ${JSON.stringify(condition.target)}, ` +
          "which is not a field path the schema declares",
        );
      }
      const entry = { target: condition.target };
      for (const kind of ["visibleIf", "enabledIf"]) {
        if (condition[kind] !== undefined) {
          checkExpression(condition[kind], `conditions[${i}].${kind}`, paths);
          entry[kind] = condition[kind];
        }
      }
      conditions.push(entry);
    }
  }

  return {
    title: typeof input.title === "string" ? input.title : undefined,
    version: typeof input.version === "string" || typeof input.version === "number"
      ? input.version
      : undefined,
    message: typeof input.message === "string" ? input.message : undefined,
    requestedSchema: schema,
    sections,
    conditions,
    fieldPaths: paths,
  };
}
