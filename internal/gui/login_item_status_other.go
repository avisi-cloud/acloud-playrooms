//go:build gui && !darwin

package gui

func systemLoginItemRequiresApproval() bool { return false }
