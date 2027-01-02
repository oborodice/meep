# Refactoring

Each item names what is right. What the [public API](architecture.md) offers counts as used. In a change, the items hold for the changed code, for code and commands in documents, and for the code right around it. The square brackets give the document that says more about a group.

## Size

Every change that adds a function, component, class, store or file, makes one longer, or takes code out of one. Length only says where to look (but see C84): what is long and does one thing stays whole.

- **C1**: A stretch of a function that has a comment for what it does and uses few of the function's variables is a function of its own, unless it would have to hand back several values.
- **C2**: Each file holds one concern, and code sits in the file that its concern belongs to. To tell concerns apart, group the functions by what they are there for, each group with its state. Groups that write the same state, have to agree on what it means, or keep an order between them (send first, then receive) are one concern. Of stored data, the state is the rows or keys, not the whole store.
- **C82**: Two groups of a file aren't one concern just because of one of these: a call or a question to the other (drop this draft, is the connection closed), what both only go through (a connection, a lock, a write helper, a type), or a rule that makes the file the only place for something.
- **C83**: A group of a few lines stays where it is used, also with state of its own. One of a few dozen lines that serves the rest of the file stays there when only tests use it from outside, or when it has no state of its own. Either has a file of its own when something needs it apart from the rest, such as a test that has to replace it, or state that begins and ends at other times.
- **C84**: A file of code over 1,000 lines, comments and empty lines included, is divided by its concerns. Otherwise the body of each pull request that adds or changes it says why it stays whole: it holds only one concern, say, or a named issue or pull request divides it (C93). Helpers of tests count, files of tests don't, and a pull request that only moves the file, or removes more lines from it than it adds, needs no reason.
- **C3**: Each class and each store has one responsibility, told apart as the concerns of a file are (C2, C82). One that grew several is split, and one too thin to stand alone is merged.
- **C79**: A function that only one place of its own file uses, tests aside, gives its lines to that place. It stays when they would need a comment there for what they do (C1), or would break another item, such as C6, C7 or C20, or a rule in a document. For a function with a file of its own, C80 decides.
- **C80**: A file of up to 15 lines of code, comments and empty lines aside, that only one other file uses goes into that one. Its own test is no user; any other test is, and so is a document that imports it. Three things keep it. A test needs it apart: to replace it, to give values to what a script or a configuration file decides, or to try what no event or request to the other file brings about, such as a time zone, an exact size or a moment between two frames. Or the other file can't take it in: it has to load without it, its state begins and ends at other times, as a dialog's does, or the two can't share a file. Or the document on the architecture names it.
- **C81**: Two files, tests aside, are one when every likely change to either also changes the other. They stay two when several other files use one of them, or when one has a reason that C80 names.
- **C6**: A function or component does one thing at one level of detail. One that does several is split, though not for a few plain steps on that level, and one that only renames a call is inlined. The handler of a route reads as its steps: take the input, act, answer. No stretch works out by hand (indexes, dates, positions, parsing) what the steps next to it leave to named functions.
- **C7**: In a function that is nested deeply, a branch that only ends the function comes first, and an inner loop with work of its own has a name.
- **C8**: No function takes a long list of parameters without a reason. Values that are handed together through two functions or more are one object with a type.
- **C9**: Each call with `true` or `false` says what it means. A boolean that is only stored or passed on as a value is right; one that chooses between two behaviors becomes two functions, or an option that the call names.

## Adding to existing code

Every change that adds to a file, class or function that exists, or a file to a folder. First tell apart what is there already: the concerns of the file (C2, C82 to C84), the responsibilities of the class (C3), what the function does (C6), or the groups of the folder (A14 and A67 to A69 and A73 to A75 of `architecture`).

- **C85**: What belongs to a concern that the file holds goes with it, where that is now, also when that concern should have a file of its own.
- **C86**: A new concern gets a file of its own, also when the existing file holds several already, unless it is so small that C83 keeps it where it is used. Lines there that belong to it, but were too few to be a concern so far, move along.
- **C87**: A new thing that a function would do gets a function of its own, unless it is a few plain steps on the level of the others.
- **C88**: When the existing file is the only place for something, such as an entry point, and the new concern gets a file of its own, the existing one gains just the access to it.
- **C89**: A new file goes with its group, where that is now, also when that group should have a subfolder. When it is the one that makes a subfolder worth it, the subfolder is made for it, and the group's other files move along in a commit of their own.
- **C93**: Any other split is a refactoring, with a [pull request of its own](../working-rules/records.md) or an issue.

## State

Every change to a variable, above all one outside functions, to the state of a component or a store, or to a field of a class.

- **C10**: Variables that describe one thing (flags, "current" values) can't contradict each other. Where a combination of them means nothing, a single value with a type for each case rules it out.
- **C11**: State kept in several places for the same ID or element ends in one place. All the ways that the thing ends go through the same function.
- **C12**: What can be worked out from other state is worked out, not stored and kept in step by hand.
- **C13**: A variable has one meaning from start to end: none is reused for something else, and no value such as `-1`, `""` or `null` means two things.
- **C14**: State lives no wider than its use: no variable of the file that one function needs, no field that one method needs, no parameter kept as a field for nothing.
- **C15**: Calls that only work in a certain order can't be made in another, or say so where they are declared: starting before using, stopping before starting again, cleaning up after.
- **C16**: What a file hands out from its state can't be changed from outside: it is `readonly`, or a copy.
- **C17**: A function whose name asks something (`is…`, `get…`, `find…`, a getter) changes nothing.

## Conditions and failures

Every change to a condition, a `switch` or a `try`, or to what happens when something fails.

- **C18**: The same question, be it a condition or a `switch` over the same cases, is asked in one place of a file, not in several functions.
- **C20**: A condition of three parts or more, or with a negated group, has a name that says what it means.
- **C21**: A special case (nothing there, empty, the first time) is settled once, at the start, not asked for again at each step.
- **C22**: The functions of a file tell their callers about failure in one way: by throwing, by a returned value or by a callback. Where they differ, the comment or the type says it.
- **C23**: A `try` holds only the statements whose failure its `catch` is meant for, and the `catch` says which failure that is.

## Repetition

Every change that adds code, a value or markup. Look for what does the same already, in the file and elsewhere.

- **C25**: Code of the same shape stands once when a change to one place needs the same change to the other. Two that only look alike and change for different reasons are right.
- **C26**: A small piece, such as an expression or a formula, that stands three times in a file is written once and has a name, when a change to one place needs the same change to the others. For a condition that several database queries share, two places are enough, also in different files.
- **C28**: Nothing is written by hand that an existing helper, a package already installed or the platform does. Nor is a script, or a helper of more than a few lines, when a package that could be added does at least what is needed and meets A70 to A72 of `architecture`, which also say when one isn't worth adding. Whoever is about to write such code looks for a package first, by the steps of [Choosing a way](../working-rules/SKILL.md#choosing-a-way), and when none fits, the pull request says briefly what was looked at and why not.
  - (browsers): The platform is only what all the browsers that the build supports can do.
- **C29**: Two values that must stay the same in one file are written once.
- **C30**: Code follows the patterns of the code around it. Operations of one kind in a file (add, rename and delete, or sending and receiving) are built alike: the same steps in the same order, the same kind of answer. A difference has a reason.

## Names

Every change that adds or renames something, changes what a named thing does or holds, or writes a number or a string into the code.

- **C31**: Every name of a constant, variable, function, class or file says what the thing is or does. A function does what its name says, no more and nothing else.
- **C32**: One word stands for one thing in a file, and it is the word that the types, `docs/` and the neighboring files use. No word stands for two things.
- **C33**: A boolean's name reads as a statement that is true or false, without a "not" in it.
- **C34**: A name says what kind of value it holds where that can be mistaken: an ID or the thing itself, a count or a position, and the unit of a number (`_MS`, `_PX`).
- **C35**: A name of one or two letters is used within a few lines of where it is set.
- **C36**: A number whose meaning the code around it doesn't show has a name, unless it stands once beside a comment that says what it is. None is written out that a constant holds already.
- **C96**: A limit, a time or a size that the code sets rests on a measurement or on a published guideline, and the comment there names it: the measurement in a few words with its result, or the guideline. The details of a measurement, such as its conditions and the full table, go in the body of the pull request. A choice about the product needs neither.
- **C37**: A string that several places must spell alike (a key, an event, a selector, an attribute) is a constant or a type. One whose text doesn't show what it means has a name, also when it stands once.

## Order

Every change that adds or moves a constant, a type, a variable or a function.

- **C38**: Related definitions sit together, as in the neighboring files. No variable is declared far from the functions that use it, and no helper stands between two unrelated functions.
- **C39**: Inside a function, a value is set right before its use, not at the top for a use far below.

## Comments

Every change to code, since a comment near it may no longer be true.

- **C40**: Each comment is true as the code is now (the names, the numbers, the order, the cases), and says something that the code doesn't. One that speaks of another file is `audit-docs`'s.
- **C42**: Each deliberate choice, and each reason that holds only at that place and that names and types can't give, has a comment beside it. What looks wrong or needless always does: a wait, an order that matters, a cast, a failure that nobody is told of.
- **C43**: No comment does the work of a name, a type or a function: a heading over a stretch that C1 makes a function, a list of which combinations are allowed, a word explained at each use.
- **C44**: A reason stands once. Where several comments in a file repeat one, it belongs at the declaration.
- **C45**: A comment stands on its own: what it relies on is in the repository, not in an issue, a pull request or a conversation. A link to a published source, such as a guideline, is fine. None tells how the code used to be, unless that explains why it is as it is.
  - (CSS): A comment or a test's name describes a class by what it does, not by its name: a name goes stale when the class changes.
- **C46**: No code is commented out, and no note of unfinished work stands without a reason why it waits.

## Form

[[Language](../working-rules/records.md#language) in records.md.]

- **C78**: [audit: the rules on language] Comments and messages are in the language that the project gives them, else in English.

## Types

Every change that adds or changes a type, a parameter, a field or a prop, turns off a check, or hands on a string or number that stands for something.

- **C48**: Each check that is turned off is still needed. Its reason stands beside it.
- **C52**: A string or number that stands for something with rules of its own uses the type or helper that exists for it. Look for keys glued together from parts and taken apart again.

## Offered, and dead

Every change that adds something for others to use, such as a function, a member, a parameter, a prop, an option or a layer, and every change that stops using one.

- **C55**: What a class, an object or a store offers is what other code needs: nothing that nobody uses, that only its own file uses, or that only tests use. Members of a class are private unless a caller needs them.
- **C56**: A parameter or prop that no place gives goes, and what every place gives the same is written inside. One that only tests give is right for what lies outside the code, such as the clock.
- **C57**: Every branch can be reached: each `default`, `else`, `??` and early return that looks like a guard has a caller that needs it. The types may already rule it out.
- **C58**: Code for older data or versions says which release still needs it, and that release can still be updated from.
- **C59**: Every returned value and callback is of use to a caller: none is always ignored, always the same or always empty.
- **C60**: What has one use has a reason beside it: a function, class or component that only passes on what it gets, and an option, type parameter or layer.
- **C61** (CSS): Every class, variable and rule that the app's CSS defines has an effect: something in the app uses it, and no later rule always wins over it. The reverse holds too: every class in the markup has an effect.

## Worth

Every change, unless it only takes something away.

- **C77**: Each change is worth the code that stays, and so is each special case, state, file and layer that serves only a rare situation, its tests included. Weigh how often the problem occurs, and what it does then, against what has to be read, tested and kept working from then on: new files, states and special cases, not only lines. Losing data and security flaws aren't weighed away by being rare. A rare accessibility bug in what already stands is weighed like any other.
- **C94**: What isn't worth its code gives way to something smaller: a simpler behavior, a narrower promise, a line in the documents, or leaving the problem as it is. Whoever chooses that says what it leaves out, and why, where the maintainer sees it: in the issue or the pull request body. No part of a reported bug is left out without a word. A review that finds a change doing too much names the smaller way, and what that leaves out.
- **C95**: What a change builds keeps the other items, those on tests and accessibility too, however rare the case. That keeping one isn't worth its code is [for the maintainer to say](SKILL.md#a-change-that-breaks-an-item).

## The server and the scripts

Every change to a route of the server or to a script.

- **C76**: The entry of a script shows the whole flow from top to bottom, and deciding is apart from running commands and printing, so that a test can give it values.
