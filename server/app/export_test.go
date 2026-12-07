package app

import (
	"archive/zip"
	"bytes"
	"errors"
	"testing"

	"github.com/mattermost/focalboard/server/model"
	"github.com/stretchr/testify/require"
)

type failingArchiveWriter struct{ err error }

func (w failingArchiveWriter) Write([]byte) (int, error) { return 0, w.err }

func TestExportArchiveWriterCompletion(t *testing.T) {
	var app App
	var output bytes.Buffer
	require.NoError(t, app.ExportArchive(&output, model.ExportArchiveOptions{}))
	archive, err := zip.NewReader(bytes.NewReader(output.Bytes()), int64(output.Len()))
	require.NoError(t, err)
	require.Len(t, archive.File, 1)
	require.Equal(t, "version.json", archive.File[0].Name)

	writeErr := errors.New("could not finish ZIP")
	err = app.ExportArchive(failingArchiveWriter{writeErr}, model.ExportArchiveOptions{})
	require.ErrorIs(t, err, writeErr)
}
