import { useRef } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import Link from '@tiptap/extension-link'
import Image from '@tiptap/extension-image'
import Underline from '@tiptap/extension-underline'
import Highlight from '@tiptap/extension-highlight'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { common, createLowlight } from 'lowlight'

const lowlight = createLowlight(common)

const actions = [
  ['Negrito', 'toggleBold'],
  ['Itálico', 'toggleItalic'],
  ['Sublinhado', 'toggleUnderline'],
  ['Destaque', 'toggleHighlight'],
  ['Título', 'toggleHeading', { level: 1 }],
  ['Subtítulo', 'toggleHeading', { level: 2 }],
  ['Lista', 'toggleBulletList'],
  ['Tarefas', 'toggleTaskList'],
  ['Código', 'toggleCodeBlock'],
  ['Citação', 'toggleBlockquote'],
] as const

export function RichEditor({
  initial,
  onChange,
  onUploadImage,
}: {
  initial: object
  onChange: (json: object) => void
  onUploadImage: (file: File) => Promise<string>
}) {
  const editorRef = useRef<Editor | null>(null)
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ codeBlock: false, heading: { levels: [1, 2, 3] } }),
      Placeholder.configure({ placeholder: 'Escreva a nota. O texto é salvo automaticamente.' }),
      Link.configure({ openOnClick: false }),
      Image,
      Underline,
      Highlight,
      TaskList,
      TaskItem.configure({ nested: true }),
      CodeBlockLowlight.configure({ lowlight }),
    ],
    content: initial,
    editorProps: {
      handlePaste(_view, event) {
        const file = Array.from(event.clipboardData?.files || []).find((item) => item.type.startsWith('image/'))
        if (!file) return false
        event.preventDefault()
        void onUploadImage(file).then((url) => editorRef.current?.chain().focus().setImage({ src: url }).run())
        return true
      },
    },
    onUpdate: ({ editor: current }) => onChange(current.getJSON()),
  })
  editorRef.current = editor

  return (
    <div className="editor rounded-3xl border border-line bg-elevated">
      <div className="flex flex-wrap gap-1 border-b border-line p-2" role="toolbar" aria-label="Formatação">
        {actions.map(([label, command, attrs]) => (
          <button
            key={label}
            type="button"
            className="rounded-full px-3 py-1 text-sm hover:bg-accentSoft"
            onClick={() => editor?.chain().focus()[command](attrs as never).run()}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className="rounded-full px-3 py-1 text-sm hover:bg-accentSoft"
          onClick={() => {
            const href = window.prompt('Endereço do link')
            if (href) editor?.chain().focus().setLink({ href }).run()
          }}
        >
          Link
        </button>
        <label className="cursor-pointer rounded-full px-3 py-1 text-sm hover:bg-accentSoft">
          Imagem
          <input
            className="sr-only"
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (!file) return
              void onUploadImage(file).then((url) => editor?.chain().focus().setImage({ src: url }).run())
              event.target.value = ''
            }}
          />
        </label>
      </div>
      <EditorContent editor={editor} className="px-5 py-4" />
    </div>
  )
}
