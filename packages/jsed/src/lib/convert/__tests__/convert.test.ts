import { describe, it, expect } from 'vitest';
import { convertMd, convert } from '../convert.js';

describe('convert', () => {
  describe('convert', () => {
    it('should return a filled-in template', () => {
      // act
      const content = '# test';
      const title = 'the title';
      const description = 'the description';
      const template = convert(content, title, description);

      // assert
      expect(template).toMatchSnapshot();
    });
  });

  describe('convertMd', () => {
    it('should convert a title', () => {
      // act
      const md = convertMd('# test');

      // assert
      expect(md).toMatchSnapshot();
    });

    it('should convert a title outline', () => {
      // act
      const md = convertMd('# level 1\n\nword\n\n## level 2');

      // assert
      expect(md).toMatchSnapshot();
    });

    it('should handle katex', () => {
      // act
      const md = convertMd('# level 1\n\nword $X \\beta = y + \\epsilon$\n\n## level 2');

      // assert
      expect(md).toMatchSnapshot();
    });

    it('should convert nested bullets', () => {
      // arrange
      const source = `# Notes

- i:FOO first
  - r:BAR nested
    - deep
- second`;
      const expected = `<h1>Notes</h1>
<ul>
<li>i:FOO first
<ul>
<li>r:BAR nested
<ul>
<li>deep</li>
</ul>
</li>
</ul>
</li>
<li>second</li>
</ul>
`;

      // act
      const html = convertMd(source);

      // assert
      expect(html).toBe(expected);
    });

    it('should escape raw html', () => {
      // act
      const html = convertMd('<script>alert(1)</script>');

      // assert
      expect(html).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>\n');
    });

    it('should return empty string for empty input', () => {
      // act
      const html = convertMd('');

      // assert
      expect(html).toBe('');
    });
  });
});
