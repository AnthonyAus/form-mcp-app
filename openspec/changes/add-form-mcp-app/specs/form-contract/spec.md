# Spec Delta

## Purpose

What a conversation is allowed to ask for: the shape of a form contract, the checks a contract must pass before a form
is drawn from it, and how each ask is identified so its answers can be told apart.

## ADDED Requirements

### Requirement: A contract describes the questions in JSON

The server SHALL accept a form contract as a single JSON object in which `requestedSchema` is a JSON Schema object
describing the answers to collect, and SHALL treat every other part of the contract as optional.

#### Scenario: A minimal contract

- **WHEN** an agent asks with a contract whose `requestedSchema` declares two properties and one of them required
- **THEN** the ask succeeds and the form it draws carries exactly those two questions, one marked required

#### Scenario: A contract written for another form renderer

- **WHEN** an agent asks with a contract carrying `requestedSchema`, `sections` and `conditions` in the shape the
  `form-dynamic-artifact` skill writes
- **THEN** the ask succeeds without the agent rewriting anything

### Requirement: A contract that cannot be drawn is refused before anything is shown

The server SHALL check a contract before drawing from it and SHALL refuse one it cannot draw, saying what is wrong,
rather than drawing a partial form or an empty one.

#### Scenario: The schema is not a schema

- **WHEN** an agent asks with a contract whose `requestedSchema` is not an object, or declares no properties
- **THEN** the ask fails with a message naming the fault, and no form appears

#### Scenario: A condition points at no question

- **WHEN** a contract's `conditions` name a target that is not a field path the schema declares
- **THEN** the ask is refused and the refusal names the path that has no field

#### Scenario: A repeatable group that is not repeatable rows

- **WHEN** a contract declares an array property whose `items` is not an object
- **THEN** the ask is refused, saying that repeatable groups collect rows of questions

### Requirement: Nothing in a contract is executed

The server SHALL read a contract as data and SHALL NOT evaluate any part of it as code.

#### Scenario: An expression that looks like code

- **WHEN** a contract's condition value is a string containing script rather than a condition object
- **THEN** the ask is refused as an invalid condition and no part of it is run

### Requirement: Keys the server does not know are kept, not fatal

The server SHALL ignore contract members it does not recognise and SHALL still draw the form, so a contract written
for a richer renderer keeps working here.

#### Scenario: A future section attribute

- **WHEN** a contract's section carries an attribute this server has never heard of
- **THEN** the form is drawn from the rest of the section and the unknown attribute is ignored

### Requirement: Every ask is identified so its answers can be attributed

Each ask SHALL be given an identity the server can report, and SHALL carry the contract's own title and version when
the contract names them, so answers arriving later can be traced to the questions they answer.

#### Scenario: Two rounds of questions in one conversation

- **WHEN** an agent asks twice in one conversation, the second contract naming a new version
- **THEN** the server reports the two asks as distinct, and each set of answers is attributed to the ask that drew it

#### Scenario: An unnamed contract

- **WHEN** a contract names no title or version
- **THEN** the ask still succeeds and is identified by the identity the server gave it
