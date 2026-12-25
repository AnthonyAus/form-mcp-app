# Spec Delta

## Purpose

How a contract becomes something a person fills in inside the conversation: the controls a question is drawn with, how
they are grouped, paged and repeated, when a question appears or is required, and how much room the form takes.

## ADDED Requirements

### Requirement: A question is drawn as a control that fits its answer

The form SHALL draw each property as a control suited to the answer it collects, using the contract's hints for the
label, the control kind, and any bounds.

#### Scenario: Hints choose the control

- **WHEN** a property declares `title`, `format: "email"`, `enum` values and numeric bounds
- **THEN** it is drawn once, labelled with the title, as an email input, a single choice over the enum values, and
  bounded by the numbers given

#### Scenario: Long free text

- **WHEN** a property declares `format: "textarea"`
- **THEN** it is drawn as a multi-line field rather than a single line

### Requirement: Sections group questions and steps page them

The form SHALL group questions into the sections a contract names, and SHALL draw one section per screen with a way
forward and back when the contract asks for steps.

#### Scenario: A sectioned form

- **WHEN** a contract declares two sections naming their fields
- **THEN** the questions appear under those section headings in that order, each field under the section that named it

#### Scenario: A wizard

- **WHEN** a contract sets `layout.mode` to `steps`
- **THEN** the questions are shown one section at a time with a way to go back and forward, and answers already given
  survive moving between screens

### Requirement: A repeatable group is added to and removed from

A property whose items are questions SHALL be drawn as rows a person can add and remove, and the answers SHALL come
back as a list in the order the rows are in.

#### Scenario: Adding a row

- **WHEN** a person adds a row to a repeatable group and fills it in
- **THEN** the answers carry one entry for that row, and removing it drops the entry

### Requirement: A question appears or is answered according to a condition

A field a contract makes conditional SHALL be hidden when its condition is not met and left visible but unusable when
it is only disabled, and a hidden field SHALL be neither asked for nor required.

#### Scenario: A follow-up question

- **WHEN** a field is visible only when another field equals a given value, and that other field holds a different
  value
- **THEN** the conditional field is not shown, and answering the form does not produce a value for it

#### Scenario: A disabled field keeps its place

- **WHEN** a field is enabled only when another field is filled
- **THEN** the field stays visible but cannot be typed into until the other one is

### Requirement: A visible required question blocks sending

Sending SHALL be refused while a question that is both declared required and visible holds no value, and the refusal
SHALL say which question is missing.

#### Scenario: A required question left empty

- **WHEN** a person tries to send with a visible required question empty
- **THEN** nothing is sent, and the missing question is named next to it

#### Scenario: A required question that is hidden

- **WHEN** a required question is hidden by a condition that is not met
- **THEN** sending succeeds without it

### Requirement: Defaults are filled in

A property carrying a default SHALL be drawn with that value already in its control.

#### Scenario: A default choice

- **WHEN** a contract declares a default for a property
- **THEN** the control for it starts holding that default and sending without touching it returns the default

### Requirement: The form fits itself to the card

The form SHALL tell its host how much room it needs and SHALL keep working at the sizes the host offers, so a short
form is not drawn in a tall empty card and a long one stays usable.

#### Scenario: A three-question form

- **WHEN** a form with three questions is drawn
- **THEN** it reports a height that fits them and the card shows all three without scrolling inside itself

#### Scenario: The host offers no expansion

- **WHEN** a host says it can only show the form inline
- **THEN** the form still draws and sends, without offering a size it was not given

### Requirement: The form is drawn from what the ask was given

The form SHALL be drawn from the contract the announcing call carried and from nothing else, and SHALL say so when it
cannot draw it.

#### Scenario: The host never delivered the contract

- **WHEN** the page is drawn without being given the contract
- **THEN** it says it has no questions rather than drawing an empty form a person might fill in
