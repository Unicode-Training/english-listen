import { describe, expect, it } from "vitest";
import { parseFolderId } from "./parse-folder-url";

const ID = "1U7eKS5IE4OScuFViQBZ5F79ASXYZfpeb";

describe("parseFolderId", () => {
  it.each([
    [`https://drive.google.com/drive/folders/${ID}`],
    [`https://drive.google.com/drive/u/0/folders/${ID}?usp=sharing`],
    [`https://drive.google.com/open?id=${ID}`],
    [ID],
    [`  ${ID}  `],
  ])("parse %s", (input) => {
    expect(parseFolderId(input)).toBe(ID);
  });

  it.each([[""], ["abc"], ["https://example.com/folders/" + ID], ["not a url!"], ["https://drive.google.com/open"]])(
    "trả null cho %s",
    (input) => {
      expect(parseFolderId(input)).toBeNull();
    },
  );
});
