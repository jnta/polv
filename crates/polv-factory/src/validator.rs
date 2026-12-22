use regex::Regex;
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::OnceLock;

const SCHEMA_FILES: [(&str, &str); 12] = [
    ("factory", include_str!("../schemas/factory.schema.json")),
    ("common", include_str!("../schemas/common.schema.json")),
    ("worker", include_str!("../schemas/worker.schema.json")),
    (
        "automation",
        include_str!("../schemas/automation.schema.json"),
    ),
    ("runner", include_str!("../schemas/runner.schema.json")),
    ("webhook", include_str!("../schemas/webhook.schema.json")),
    ("scorer", include_str!("../schemas/scorer.schema.json")),
    (
        "benchmark-suite",
        include_str!("../schemas/benchmark-suite.schema.json"),
    ),
    (
        "benchmark-task",
        include_str!("../schemas/benchmark-task.schema.json"),
    ),
    ("import", include_str!("../schemas/import.schema.json")),
    (
        "component-exports",
        include_str!("../schemas/component-exports.schema.json"),
    ),
    ("settings", include_str!("../schemas/settings.schema.json")),
];

type Docs = HashMap<&'static str, Value>;

fn documents() -> &'static Docs {
    static DOCS: OnceLock<Docs> = OnceLock::new();
    DOCS.get_or_init(|| {
        let mut map = HashMap::new();
        for (name, raw) in SCHEMA_FILES {
            let value: Value = serde_json::from_str(raw).expect("schema OFS embutido inválido");
            map.insert(name, value);
        }
        map
    })
}

pub fn has_schema(name: &str) -> bool {
    documents().contains_key(name)
}

/// Valida um documento contra um dos schemas OFS v0.2.0 embutidos.
/// Retorna pares (path, mensagem) no estilo `$...`.
pub fn validate(schema_name: &'static str, value: &Value) -> Vec<(String, String)> {
    let docs = documents();
    let Some(root) = docs.get(schema_name) else {
        return vec![(
            ("$").into(),
            format!("schema OFS desconhecido: {schema_name}"),
        )];
    };
    let ctx = Ctx { docs };
    let mut errors = Vec::new();
    ctx.validate_in(value, root, "$", &mut errors, root, schema_name);
    errors
}

struct Ctx {
    docs: &'static Docs,
}

impl Ctx {
    fn resolve(
        &self,
        reference: &str,
        current_root: &'static Value,
        current_file: &'static str,
    ) -> Option<(&'static Value, &'static Value, &'static str)> {
        let (file_part, pointer) = match reference.split_once('#') {
            Some((file, ptr)) => (file, ptr),
            None => (reference, ""),
        };
        let (file, root): (&'static str, &'static Value) = if file_part.is_empty() {
            (current_file, current_root)
        } else {
            let stem = file_part.trim_end_matches(".schema.json");
            let (key, doc) = self.docs.get_key_value(stem)?;
            (*key, doc)
        };
        let mut node: &'static Value = root;
        if !pointer.is_empty() {
            for raw in pointer.trim_start_matches('/').split('/') {
                let part = raw.replace("~1", "/").replace("~0", "~");
                node = node.get(part.as_str())?;
            }
        }
        Some((node, root, file))
    }
}

fn json_type(value: &Value) -> &'static str {
    match value {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(n) => {
            if n.is_i64() || n.is_u64() {
                "integer"
            } else {
                "number"
            }
        }
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

fn type_matches(value: &Value, expected: &str) -> bool {
    match expected {
        "number" => value.is_number(),
        "integer" => match value {
            Value::Number(n) => {
                n.is_i64() || n.is_u64() || n.as_f64().map(|f| f.fract() == 0.0).unwrap_or(false)
            }
            _ => false,
        },
        other => json_type(value) == other,
    }
}

fn regex_matches(pattern: &str, text: &str) -> bool {
    Regex::new(pattern)
        .map(|re| re.is_match(text))
        .unwrap_or(false)
}

fn canonical(value: &Value) -> String {
    serde_json::to_string(value).unwrap_or_default()
}

impl Ctx {
    fn validate_in(
        &self,
        value: &Value,
        schema: &'static Value,
        path: &str,
        errors: &mut Vec<(String, String)>,
        current_root: &'static Value,
        current_file: &'static str,
    ) {
        let Some(obj) = schema.as_object() else {
            if schema == &Value::Bool(false) {
                errors.push((path.into(), "valor proibido pelo schema".into()));
            }
            return;
        };
        if let Some(reference) = obj.get("$ref").and_then(|v| v.as_str()) {
            if let Some((resolved, next_root, next_file)) =
                self.resolve(reference, current_root, current_file)
            {
                self.validate_in(value, resolved, path, errors, next_root, next_file);
            } else {
                errors.push((
                    path.into(),
                    format!("referência não resolvida: {reference}"),
                ));
            }
        }
        if let Some(constant) = obj.get("const") {
            if value != constant {
                errors.push((
                    path.into(),
                    format!("deve ser exatamente {}", canonical(constant)),
                ));
            }
        }
        if let Some(Value::Array(options)) = obj.get("enum") {
            if !options.iter().any(|o| o == value) {
                errors.push((path.into(), "valor fora do enum permitido".into()));
            }
        }
        if let Some(types) = obj.get("type") {
            let ok = match types {
                Value::String(t) => type_matches(value, t),
                Value::Array(list) => list
                    .iter()
                    .filter_map(|t| t.as_str())
                    .any(|t| type_matches(value, t)),
                _ => true,
            };
            if !ok {
                errors.push((
                    path.into(),
                    format!("tipo inválido (esperado {})", canonical(types)),
                ));
                return;
            }
        }

        if let Some(Value::Array(all)) = obj.get("allOf") {
            for sub in all {
                self.validate_in(value, sub, path, errors, current_root, current_file);
            }
        }
        if let Some(Value::Array(any)) = obj.get("anyOf") {
            let valid = any
                .iter()
                .any(|sub| self.is_valid(value, sub, current_root, current_file));
            if !valid {
                errors.push((
                    path.into(),
                    "não satisfaz nenhuma alternativa (anyOf)".into(),
                ));
            }
        }
        if let Some(Value::Array(one)) = obj.get("oneOf") {
            let count = one
                .iter()
                .filter(|sub| self.is_valid(value, sub, current_root, current_file))
                .count();
            if count != 1 {
                errors.push((
                    path.into(),
                    format!("deve satisfazer exatamente uma alternativa (oneOf: {count})"),
                ));
            }
        }
        if let Some(not) = obj.get("not") {
            if self.is_valid(value, not, current_root, current_file) {
                errors.push((path.into(), "viola restrição `not`".into()));
            }
        }
        if let Some(condition) = obj.get("if") {
            let cond_ok = self.is_valid(value, condition, current_root, current_file);
            if cond_ok {
                if let Some(then_schema) = obj.get("then") {
                    self.validate_in(value, then_schema, path, errors, current_root, current_file);
                }
            } else if let Some(else_schema) = obj.get("else") {
                self.validate_in(value, else_schema, path, errors, current_root, current_file);
            }
        }

        match value {
            Value::String(text) => {
                if let Some(pattern) = obj.get("pattern").and_then(|v| v.as_str()) {
                    if !regex_matches(pattern, text) {
                        errors.push((path.into(), format!("não corresponde ao padrão {pattern}")));
                    }
                }
                if let Some(min) = obj.get("minLength").and_then(|v| v.as_u64()) {
                    if text.chars().count() < min as usize {
                        errors.push((path.into(), format!("texto menor que {min}")));
                    }
                }
                if let Some(max) = obj.get("maxLength").and_then(|v| v.as_u64()) {
                    if text.chars().count() > max as usize {
                        errors.push((path.into(), format!("texto maior que {max}")));
                    }
                }
            }
            Value::Number(number) => {
                let numeric = number.as_f64().unwrap_or(0.0);
                if let Some(min) = obj.get("minimum").and_then(|v| v.as_f64()) {
                    if numeric < min {
                        errors.push((path.into(), format!("menor que o mínimo {min}")));
                    }
                }
                if let Some(max) = obj.get("maximum").and_then(|v| v.as_f64()) {
                    if numeric > max {
                        errors.push((path.into(), format!("maior que o máximo {max}")));
                    }
                }
                if let Some(multiple) = obj.get("multipleOf").and_then(|v| v.as_f64()) {
                    if multiple > 0.0
                        && ((numeric / multiple).round() * multiple - numeric).abs() > 1e-9
                    {
                        errors.push((path.into(), format!("não é múltiplo de {multiple}")));
                    }
                }
            }
            Value::Array(items) => {
                if let Some(min) = obj.get("minItems").and_then(|v| v.as_u64()) {
                    if (items.len() as u64) < min {
                        errors.push((path.into(), format!("lista com menos de {min} itens")));
                    }
                }
                if let Some(max) = obj.get("maxItems").and_then(|v| v.as_u64()) {
                    if (items.len() as u64) > max {
                        errors.push((path.into(), format!("lista com mais de {max} itens")));
                    }
                }
                if obj.get("uniqueItems").and_then(|v| v.as_bool()) == Some(true) {
                    let mut seen = HashSet::new();
                    for item in items {
                        if !seen.insert(canonical(item)) {
                            errors.push((path.into(), "itens duplicados".into()));
                            break;
                        }
                    }
                }
                if let Some(item_schema) = obj.get("items") {
                    for (i, item) in items.iter().enumerate() {
                        let child = format!("{path}[{i}]");
                        self.validate_in(
                            item,
                            item_schema,
                            &child,
                            errors,
                            current_root,
                            current_file,
                        );
                    }
                }
            }
            Value::Object(map) => {
                if let Some(min) = obj.get("minProperties").and_then(|v| v.as_u64()) {
                    if (map.len() as u64) < min {
                        errors.push((path.into(), format!("objeto com menos de {min} chaves")));
                    }
                }
                let mut props: BTreeMap<&str, &'static Value> = BTreeMap::new();
                if let Some(Value::Object(defined)) = obj.get("properties") {
                    for (k, v) in defined {
                        props.insert(k.as_str(), v);
                    }
                }
                let patterns: Vec<(&str, &'static Value)> = obj
                    .get("patternProperties")
                    .and_then(|v| v.as_object())
                    .map(|m| m.iter().map(|(k, v)| (k.as_str(), v)).collect())
                    .unwrap_or_default();
                if let Some(Value::Array(required)) = obj.get("required") {
                    for key in required.iter().filter_map(|v| v.as_str()) {
                        if !map.contains_key(key) {
                            errors.push((path.into(), format!("campo obrigatório ausente: {key}")));
                        }
                    }
                }
                if let Some(Value::Object(dep)) = obj.get("dependentRequired") {
                    for (key, list) in dep {
                        if map.contains_key(key) {
                            if let Some(req) = list.as_array() {
                                for required in req.iter().filter_map(|v| v.as_str()) {
                                    if !map.contains_key(required) {
                                        errors.push((
                                            path.into(),
                                            format!("{key} exige o campo {required}"),
                                        ));
                                    }
                                }
                            }
                        }
                    }
                }
                if let Some(names_schema) = obj.get("propertyNames") {
                    for key in map.keys() {
                        let child = format!("{path}.<chave:{key}>");
                        self.validate_in(
                            &Value::String(key.clone()),
                            names_schema,
                            &child,
                            errors,
                            current_root,
                            current_file,
                        );
                    }
                }
                for (key, child_value) in map {
                    let child_path = format!("{path}.{key}");
                    let mut matched = false;
                    if let Some(subschema) = props.get(key.as_str()) {
                        matched = true;
                        if **subschema == Value::Bool(false) {
                            errors
                                .push((child_path.clone(), "campo proibido neste contexto".into()));
                        } else {
                            self.validate_in(
                                child_value,
                                subschema,
                                &child_path,
                                errors,
                                current_root,
                                current_file,
                            );
                        }
                    }
                    for (pattern, subschema) in &patterns {
                        if regex_matches(pattern, key) {
                            matched = true;
                            self.validate_in(
                                child_value,
                                subschema,
                                &child_path,
                                errors,
                                current_root,
                                current_file,
                            );
                        }
                    }
                    if !matched {
                        if let Some(additional) = obj.get("additionalProperties") {
                            if *additional == Value::Bool(false) {
                                errors.push((
                                    child_path.clone(),
                                    "chave desconhecida pelo schema OFS".into(),
                                ));
                            } else if *additional != Value::Bool(true) {
                                self.validate_in(
                                    child_value,
                                    additional,
                                    &child_path,
                                    errors,
                                    current_root,
                                    current_file,
                                );
                            }
                        }
                    }
                }
            }
            _ => {}
        }
    }

    fn is_valid(
        &self,
        value: &Value,
        schema: &'static Value,
        current_root: &'static Value,
        current_file: &'static str,
    ) -> bool {
        let mut errors = Vec::new();
        self.validate_in(value, schema, "$", &mut errors, current_root, current_file);
        errors.is_empty()
    }
}
