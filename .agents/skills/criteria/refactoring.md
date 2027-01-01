# Refactoring

Each item names what is right. The square brackets give the point of [Code](../../../docs/REVIEWING.md#code) in REVIEWING.md that a group comes from, or its other source.

## Size

[Class size, function size, file boundaries, deep nesting, long parameter lists.]

- **C1**: [audit: the list Code] A stretch of a function that has a comment for what it does and uses few of the function's variables is a function of its own, unless it would have to hand back several values.
- **C2**: [audit: the list Code] Each file holds one concern, as "File boundaries" in [Code](../../../docs/REVIEWING.md#code) tells them apart.
- **C3**: [audit: the list Code] The same within each class and each store, for its responsibilities ("Class size" there).
- **C79**: A function that only one place of its own file uses, tests aside, gives its lines to that place. It stays when they would need a comment there for what they do (C1), or would break another item, such as C6, C7 or C20, or a rule in a document. For a function with a file of its own, C80 decides.
- **C80**: A file of up to 15 lines of code, comments and empty lines aside, that only one other file uses goes into that one. Its own test is no user; any other test is, and so is a document that imports it. Three things keep it. A test needs it apart: to replace it, to give values to what a script or a configuration file decides, or to try what no event or request to the other file brings about, such as a time zone, an exact size or a moment between two frames. Or the other file can't take it in: it has to load without it, its state begins and ends at other times, as a dialog's does, or the two can't share a file. Or the document on the architecture names it.
- **C81**: Two files, tests aside, are one when every likely change to either also changes the other. They stay two when several other files use one of them, or when one has a reason that C80 names.
- **C6**: [audit: the list Code] The steps of a function are on one level: no stretch works out by hand (indexes, dates, positions, parsing) what the steps next to it leave to named functions.
- **C7**: [audit: the list Code] In a function that is nested deeply, a branch that only ends the function comes first, and an inner loop with work of its own has a name.
- **C8**: [audit: the list Code] Values that are handed together through two functions or more are one object with a type, above all in the functions with many parameters.
- **C9**: [audit: the list Code] Each call with `true` or `false` says what it means. A boolean that is only stored or passed on as a value is right; one that chooses between two behaviors becomes two functions, or an option that the call names.

## State

[Primitive obsession, types. Variables outside functions, the state of components and stores, and fields of classes.]

- **C10**: Variables that describe one thing (flags, "current" values) can't contradict each other. Where a combination of them means nothing, a single value with a type for each case rules it out.
- **C11**: State kept in several places for the same ID or element ends in one place. All the ways that the thing ends go through the same function.
- **C12**: What can be worked out from other state is worked out, not stored and kept in step by hand.
- **C13**: A variable has one meaning from start to end: none is reused for something else, and no value such as `-1`, `""` or `null` means two things.
- **C14**: State lives no wider than its use: no variable of the file that one function needs, no field that one method needs, no parameter kept as a field for nothing.
- **C15**: Calls that only work in a certain order can't be made in another, or say so where they are declared: starting before using, stopping before starting again, cleaning up after.
- **C16**: What a file hands out from its state can't be changed from outside: it is `readonly`, or a copy.
- **C17**: A function whose name asks something (`is…`, `get…`, `find…`, a getter) changes nothing.

## Conditions and failures

[Deep nesting, inconsistency, duplication.]

- **C18**: [audit: the list Code] The same question, be it a condition or a `switch` over the same cases, is asked in one place of a file, not in several functions.
- **C20**: A condition of three parts or more, or with a negated group, has a name that says what it means.
- **C21**: A special case (nothing there, empty, the first time) is settled once, at the start, not asked for again at each step.
- **C22**: The functions of a file tell their callers about failure in one way: by throwing, by a returned value or by a callback. Where they differ, the comment or the type says it.
- **C23**: A `try` holds only the statements whose failure its `catch` is meant for, and the `catch` says which failure that is.

## Repetition

[Duplication, inconsistency, existing patterns.]

- **C25**: [audit: the list Code] Code of the same shape stands once when a change to one place needs the same change to the other. Two that only look alike and change for different reasons are right.
- **C26**: [audit: the list Code] The same for small pieces: an expression, a formula or a query condition that stands three times in a file.
- **C28**: [audit: the list Code] Nothing is written by hand that an existing helper, a package already installed or the platform does.
- **C29**: [audit: the list Code] Two values that must stay the same in one file are written once.
- **C30**: [audit: the list Code] Operations of one kind in a file (add, rename and delete, or sending and receiving) are built alike: the same steps in the same order, the same kind of answer. A difference has a reason.

## Names

[Names, magic numbers and strings.]

- **C31**: [audit: the list Code] Every function does what its name says, no more and nothing else.
- **C32**: [audit: the list Code] One word stands for one thing in a file, and it is the word that the types, `docs/` and the neighboring files use. No word stands for two things.
- **C33**: A boolean's name reads as a statement that is true or false, without a "not" in it.
- **C34**: A name says what kind of value it holds where that can be mistaken: an ID or the thing itself, a count or a position, and the unit of a number (`_MS`, `_PX`).
- **C35**: A name of one or two letters is used within a few lines of where it is set.
- **C36**: [audit: the list Code] A number may stay without a name when it stands once beside a comment that says what it is. It isn't one that a constant holds already.
- **C37**: [audit: the list Code] A string that several places must spell alike (a key, an event, a selector, an attribute) is a constant or a type.

## Order

[Definition order.]

- **C38**: [audit: the list Code] No code uses a constant, a type or a helper declared below it, no variable is declared far from the functions that use it, and no helper stands between two unrelated functions.
- **C39**: Inside a function, a value is set right before its use, not at the top for a use far below.

## Comments

[Comments; [Comments](../../../docs/CODE.md#comments) and [Where text goes](../../../docs/REVIEWING.md#where-text-goes) for what they hold.]

- **C40**: [audit: the list Docs and wording] Each comment is true as the code is now (the names, the numbers, the order, the cases), and says something that the code doesn't. One that speaks of another file is `audit-docs`'s.
- **C42**: [audit: the list Code] What looks wrong or needless has its reason beside it: a wait, an order that matters, a cast.
- **C43**: No comment does the work of a name, a type or a function: a heading inside a long function, a list of which combinations are allowed, a word explained at each use.
- **C44**: [audit: the list Code] A reason stands once. Where several comments in a file repeat one, it belongs at the declaration.
- **C45**: No comment tells how the code used to be, unless that explains why it is as it is.
- **C46**: No code is commented out, and no note of unfinished work stands without a reason why it waits.

## Form

[[Language](../working-rules/records.md#language) in records.md.]

- **C78**: [audit: the rules on language] Comments and messages are in the language that the project gives them, else in English.

## Types

[Types, primitive obsession.]

- **C48**: Each check that is turned off is still needed. Its reason stands beside it.
- **C52**: [audit: the list Code] A string or number that stands for something with rules of its own uses the type or helper that exists for it. Look for keys glued together from parts and taken apart again.

## Offered, and dead

[Public and private, dead code, needless abstraction.]

- **C55**: [audit: the list Code] What a class, an object or a store offers is as "Public and private" in REVIEWING.md says: nothing that nobody uses, that only its own file uses, or that only tests use.
- **C56**: [audit: the list Code] A parameter or prop that no place gives goes, and what every place gives the same is written inside. One that only tests give is right for what lies outside the code, such as the clock.
- **C57**: [audit: the list Code] Every branch can be reached: each `default`, `else`, `??` and early return that looks like a guard has a caller that needs it. The types may already rule it out.
- **C58**: Code for older data or versions says which release still needs it, and that release can still be updated from.
- **C59**: Every returned value and callback is of use to a caller: none is always ignored, always the same or always empty.
- **C60**: [audit: the list Code] What has one use has a reason beside it: a function, class or component that only passes on what it gets, and an option, type parameter or layer.

## Worth

[Worth.]

- **C77**: [audit: the list Code] Each special case, state, file and layer that serves only a rare situation is worth the code that stays, its tests included.

## The Worker and the scripts

[[Server](../../../docs/ARCHITECTURE.md#server) in ARCHITECTURE.md, [Scripts](../../../docs/CODE.md#scripts) in CODE.md, and fixed procedures in REVIEWING.md.]

- **C73**: A route's handler reads as its steps: take the input, act, answer. A query condition that several queries share has a name.
- **C76**: In a script, deciding is apart from running commands and printing, so that a test can give it values.
