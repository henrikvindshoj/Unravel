import { member } from "./path.js";
import { checkReferences, type Configuration } from "./references.js";
import Ajv, { type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import schema from "../../../../schemas/config.schema.json" with { type: "json" };

export interface ConfigurationError {
  path: string;
  message: string;
}

const authentication = schema.$defs.api.properties.authentication;
const paging = schema.$defs.paging;

// Each variant requires a distinct type. Only report errors from the
// selected variant, leaving the published schema portable JSON Schema.
function compile() {
  const local = structuredClone(schema);
  for (const group of [
    local.$defs.api.properties.authentication,
    local.$defs.paging,
  ]) {
    Object.assign(group, {
      type: "object",
      discriminator: { propertyName: "type" },
    });
  }
  return new Ajv({
    strict: true,
    ownProperties: true,
    allErrors: true,
    discriminator: true,
  }).compile<Configuration>(local);
}
let validator: ValidateFunction<Configuration> | undefined;

function fieldPath(root: unknown, pointer: string) {
  let path = "$";
  let current = root;
  for (const part of pointer.split("/").slice(1)) {
    const key = part.replaceAll("~1", "/").replaceAll("~0", "~");
    path += Array.isArray(current) ? "[" + key + "]" : member(key);
    current = (current as Record<string, unknown>)[key];
  }
  return path;
}

function describe(input: unknown, error: ErrorObject): ConfigurationError {
  const path = fieldPath(input, error.instancePath);
  const { keyword, params, propertyName } = error;
  if (propertyName !== undefined)
    return {
      path: path + member(propertyName),
      message:
        "Names must start with a letter and contain only letters, digits, underscores or hyphens.",
    };
  switch (keyword) {
    case "required":
      return {
        path: path + member(params.missingProperty),
        message: "Required field is missing.",
      };
    case "additionalProperties":
      return {
        path: path + member(params.additionalProperty),
        message: "Unknown field.",
      };
    case "discriminator": {
      const variants = error.instancePath.endsWith("/authentication")
        ? authentication
        : paging;
      const options = variants.oneOf.flatMap((v) => v.properties.type.enum);
      return {
        path: path + member(params.tag),
        message: "Expected one of " + options.join(", ") + ".",
      };
    }
    case "pattern": {
      const { entity, request, api } = schema.$defs;
      const expectations: Record<string, string> = {
        [entity.properties.id.pattern]:
          "Expected a field path such as id or account.id.",
        [entity.properties.color.pattern]:
          "Expected a six-digit hex colour such as #87b6ff.",
        [request.properties.endpoint.pattern]:
          "Expected an endpoint starting with a single slash.",
        [api.properties.baseUrl.pattern]:
          "Expected an HTTPS base URL without a query or fragment.",
      };
      return {
        path,
        message: expectations[params.pattern] ?? "Invalid format.",
      };
    }
    case "const":
      return {
        path,
        message: "Expected " + JSON.stringify(params.allowedValue) + ".",
      };
    case "enum":
      return {
        path,
        message: "Expected one of " + params.allowedValues.join(", ") + ".",
      };
    default:
      return { path, message: error.message ?? "Invalid field." };
  }
}

/** Validate parsed JSON without executing requests, mutating data or resolving external schemas. */
export function validateConfiguration(
  input: unknown,
  options: { connectors?: readonly string[] } = {},
): ConfigurationError[] {
  validator ??= compile();
  if (validator(input)) return checkReferences(input, options.connectors);
  return (validator.errors ?? [])
    .filter((error) => error.keyword !== "propertyNames")
    .map((error) => describe(input, error));
}
