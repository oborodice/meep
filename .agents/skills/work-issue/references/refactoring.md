# Refactoring review

Apply every item to the changed code and to the code right around it.

## General

- File boundaries: each file holds one concern, and code sits in the file its concern belongs to.
- Folders: a file sits with the files of its feature or concern (`src/lib/memos/card/`, `src/lib/images/viewer/`, `src/lib/focus/`); shared UI parts go in `src/lib/ui/`, and small helpers that belong to no one feature stay directly in `src/lib/`. A folder gets subfolders when it grows separate groups of files, and no subfolder is made for a single file.
- Class size: a class has one responsibility; split one that grew several, and merge one too thin to stand alone.
- Function size: a function or component does one thing at one level of detail; split long ones, inline ones that only rename a call.
- Names of constants, variables, functions, classes and files say what the thing is or does, and use the same words as elsewhere for the same thing.
- Definition order: constants and helpers come before the code that uses them, and related definitions sit together, as in the neighboring files.
- Comments: none that restate the code; every non-obvious reason or deliberate choice has one.
- Magic numbers and strings: name them, or take them from the existing constants.
- Types: as narrow as the values allow (unions and literal types over `string`), no `any` or needless casts, and a named type for a concept used in several places.
- Public and private: export only what other code uses, not a function that only its test calls; keep class members private unless callers need them.
- Duplication: the same logic, value or markup in more than one place.
- Dead code: unused exports, variables, parameters, props, CSS classes and branches.
- Deep nesting; return early.
- Long parameter lists, or boolean parameters that switch behavior.
- Feature envy: code that mostly works on another module's data belongs there.
- Primitive obsession: a bare string or number standing for a concept that has a type or helper.
- Needless abstraction: a wrapper, option or layer with one caller and no reason.
- Inconsistency: similar code that does the same thing in a different way.

## This project

- New code follows the existing patterns and uses the existing helpers instead of adding parallel ones; where files go is the Folders item above.
- The changed code follows every section of AGENTS.md it touches, including comments that give reasons only.
