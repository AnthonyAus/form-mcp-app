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

### Requirement: Number keys reach the most important buttons and choices

While the form holds focus, the number keys `1`-`9` and `0` SHALL reach at most ten of the form's buttons and choices,
`1`-`9` in order and `0` for the tenth, so a form can be answered without a pointer.

#### Scenario: Choosing an answer with a number

- **WHEN** a question is drawn with choices and one of them holds the key `3`
- **THEN** pressing `3` selects that choice, as though it had been clicked

#### Scenario: Sending with a number

- **WHEN** the send button holds a number and that number is pressed
- **THEN** the form is sent, exactly as pressing the button does

#### Scenario: More controls than keys

- **WHEN** more than ten buttons and choices are drawn
- **THEN** the first ten hold keys, and the rest are reached by pointer or Tab as usual, with no key claimed for them

### Requirement: A digit typed into a field stays a digit

A number key SHALL type into a control a person types into and SHALL NOT act as a shortcut there, and the shortcuts
SHALL work again once focus leaves it.

#### Scenario: A number as an answer

- **WHEN** a person types `12` into a field asking for a number
- **THEN** the field holds `12` and no bound button or choice reacts

#### Scenario: Focus returns to the form

- **WHEN** focus leaves a text field and returns to the form itself
- **THEN** the number keys act as shortcuts again

### Requirement: A shortcut is shown before it is used

Every control that holds a number key SHALL show that key on itself, so a person can see what the numbers do without
pressing them blind.

#### Scenario: A choice marked with its key

- **WHEN** a choice holds the key `2`
- **THEN** the key is shown on that choice, and not on any other

### Requirement: Number keys do not take over the keyboard

A number key binding SHALL NOT interfere with the keyboard the form already has: Tab, the arrow keys and Enter SHALL
keep working, and a number pressed while another modifier is held SHALL be left to the host.

#### Scenario: Tabbing between questions

- **WHEN** a person presses Tab while the form holds focus
- **THEN** focus moves to the next control and no shortcut fires

#### Scenario: A host shortcut

- **WHEN** a number is pressed while a modifier such as Command or Control is held
- **THEN** the form ignores it and the host keeps the key

### Requirement: Which controls hold keys does not change under the person

Key assignments SHALL be fixed when the form is drawn and SHALL NOT be reshuffled while it is on screen, and a
question a condition hides SHALL NOT hand its key to another control.

#### Scenario: A bound question is hidden

- **WHEN** a question holding a number is hidden by a condition that becomes true
- **THEN** that number does nothing, and the control beside it keeps the key it had

#### Scenario: A second round of questions

- **WHEN** a new contract arrives and a new form is drawn
- **THEN** keys are assigned afresh for the new questions
